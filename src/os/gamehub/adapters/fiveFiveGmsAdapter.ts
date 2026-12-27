// -------------------------------------------------------------------------
// GlassiumOS GameHub External Adapter: 55GMS (Step 12-3)
// Runtime Catalog: https://cdn.jsdelivr.net/gh/55gms/55GMS@main/static/assets/json/load/g.json
// Embed Host:      https://55gms.com/misc/play/?title=...&link=... (+ direct /misc/<slug>/ mirror)
//
// AGPL-3.0 License Boundary:
//   GlassiumOS NEVER bundles, copies, or embeds any 55GMS source code, HTML,
//   assets, or catalog JSON in this repository. This adapter fetches the public
//   remote catalog JSON at runtime and mounts external HTTPS embed URLs inside
//   an isolated cross-origin iframe WITHOUT allow-same-origin.
// -------------------------------------------------------------------------

import type { GameCategory } from '../../apps/gameHubCatalog';
import { sanitizeHttpsUrl } from '../sourceStorage';
import type { GameSourceAdapter, NormalizedGameEntry, ResolvedPlayTarget } from '../types';

export const FIVE_FIVE_GMS_DEFAULT_ENDPOINT =
  'https://cdn.jsdelivr.net/gh/55gms/55GMS@main/static/assets/json/load/g.json';
export const FIVE_FIVE_GMS_HOST_ORIGIN = 'https://55gms.com';
export const FIVE_FIVE_GMS_STATIC_CDN_BASE =
  'https://cdn.jsdelivr.net/gh/55gms/55GMS@main/static';
export const FIVE_FIVE_GMS_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

interface FiveFiveGmsRawItem {
  name?: string;
  title?: string;
  url?: string;
  link?: string;
  image?: string;
  author?: string;
  usesProxy?: boolean;
  preview?: string;
}

const NON_GAME_TITLE_PATTERN = /^\[!!\]|request\s+a\s+game|discord|google\s+form|suggest\s+a\s+game/i;
const NON_GAME_HOST_PATTERN = /(^|\.)(docs\.google\.com|forms\.gle|discord\.gg|discord\.com)$/i;

const POPULAR_SLUGS = new Set([
  '1v1-lol',
  '2048',
  '8-ball-pool',
  'eight-ball-pool',
  'bacon-may-die',
  'basket-random',
  'bitlife',
  'cookie-clicker',
  'crazycars',
  'crossy-road',
  'dadish3d',
  'drive-mad',
  'fnaf',
  'fnf',
  'geometry-dash',
  'gettingoverit',
  'infinite-craft',
  'kour-io',
  'little-alchemy-2',
  'monkey-mart',
  'moto-x3m',
  'plants-vs-zombies',
  'pvz',
  'retro-bowl',
  'run-3',
  'slope',
  'smash-karts',
  'snow-rider-3d',
  'stickman-hook',
  'subway-surfers',
  'temple-run-2',
  'tiny-fishing',
]);

function slugifyId(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
}

function buildTimeoutSignal(signal: AbortSignal | undefined, ms: number): AbortSignal | undefined {
  const timeoutSignal =
    typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(ms) : undefined;
  if (signal && timeoutSignal && typeof AbortSignal.any === 'function') {
    return AbortSignal.any([signal, timeoutSignal]);
  }
  return signal || timeoutSignal;
}

function uniqueValidHttpsUrls(candidates: Array<string | undefined>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const c of candidates) {
    const safe = sanitizeHttpsUrl(c);
    if (safe && !seen.has(safe)) {
      seen.add(safe);
      out.push(safe);
    }
  }
  return out;
}

function extractMiscSlugFromImage(image?: string): string | undefined {
  if (!image || typeof image !== 'string') return undefined;
  const match = image.match(/\/misc\/([^/?#]+)\//i);
  if (!match) return undefined;
  const slug = match[1].trim();
  if (!slug || slug.includes('..') || slug.toLowerCase() === 'play' || slug.toLowerCase() === 'flash') {
    return undefined;
  }
  return slug;
}

function extractLinkParam(playUrl: string): string | undefined {
  try {
    const parsed = new URL(playUrl);
    const linkParam = parsed.searchParams.get('link')?.trim();
    if (!linkParam || linkParam.includes('..')) return undefined;
    return linkParam;
  } catch {
    return undefined;
  }
}

function isSimpleFolderSlug(val: string): boolean {
  return /^[a-z0-9][a-z0-9._-]{0,63}$/i.test(val) && !val.includes('..') && val.toLowerCase() !== 'nowgg';
}

function resolveThumbnailUrl(rawImage?: string): string | undefined {
  if (!rawImage || typeof rawImage !== 'string') return undefined;
  const trimmed = rawImage.trim();
  if (!trimmed || trimmed.includes('..')) return undefined;
  if (trimmed.startsWith('https://')) {
    return sanitizeHttpsUrl(trimmed);
  }
  if (trimmed.startsWith('/')) {
    return sanitizeHttpsUrl(`${FIVE_FIVE_GMS_STATIC_CDN_BASE}${trimmed}`);
  }
  return undefined;
}

function inferFiveFiveGmsCategory(title: string, slug: string): GameCategory {
  const hay = `${title} ${slug}`.toLowerCase();
  if (/\b(fnf|friday night|rhythm|osu|beat|piano|geometry dash|music|dance)\b/.test(hay)) {
    return 'Rhythm';
  }
  if (/\b(fnaf|freddy|horror|granny|baldi|backrooms|slender|scary|zombie|buckshot|poppy|nightmare)\b/.test(hay)) {
    return 'Horror';
  }
  if (
    /\b(drift|rac|kart|moto|car|drive|rally|bike|slope|truck|highway|traffic|run 3|tunnel rush|snow rider|temple run|subway|rocket league|parkour)\b/.test(
      hay
    )
  ) {
    return 'Racing';
  }
  if (
    /\b(1v1|fps|shoot|sniper|gun|doom|quake|krunker|kour|tank|combat|warfare|csgo|shell shocker|rooftop|bullet|strike|battle)\b/.test(
      hay
    )
  ) {
    return 'FPS';
  }
  if (
    /\b(2048|puzzle|tetris|chess|sudoku|minesweeper|wordle|solitaire|blackjack|pool|billiard|mahjong|portal|cut the rope|clicker|idle|cookie|alchemy|craft|block|stack|flappy|fishing|card)\b/.test(
      hay
    )
  ) {
    return 'Puzzle';
  }
  if (
    /\b(rpg|minecraft|pokemon|zelda|bitlife|sandbox|simulator|tycoon|papas|papa's|mario|sonic|plants vs|pvz|dadish|getting over it|adventure|survival|tower)\b/.test(
      hay
    )
  ) {
    return 'RPG';
  }
  return 'Action';
}

function inferFiveFiveGmsEngine(title: string, linkParam?: string): 'HTML5' | 'Flash' | 'Emulator' {
  const hay = `${title} ${linkParam || ''}`.toLowerCase();
  if (/\.swf\b|\/flash\/|flash\/index\.html/.test(hay)) {
    return 'Flash';
  }
  if (/\b(gba|nds|nes|snes|n64|emulator|webretro|mario 64|pokemon emerald|pokemon fire)\b/.test(hay)) {
    return 'Emulator';
  }
  return 'HTML5';
}

/**
 * Probes an external 55GMS URL using HTTP GET (canceling body stream immediately).
 * Returns 'ok' when HTTP 2xx HTML is confirmed, 'cors-opaque' when cross-origin CORS
 * blocks header inspection (iframe may still embed directly), or 'failed' on hard HTTP error.
 */
async function probeFiveFiveGmsUrl(
  url: string,
  signal?: AbortSignal
): Promise<'ok' | 'cors-opaque' | 'failed'> {
  try {
    const res = await fetch(url, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      signal: buildTimeoutSignal(signal, 6000),
    });

    try {
      await res.body?.cancel();
    } catch {
      // ignore stream cancel errors
    }

    if (!res.ok) return 'failed';
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct && !ct.includes('text/html') && !ct.includes('application/xhtml')) {
      return 'failed';
    }
    return 'ok';
  } catch {
    if (signal?.aborted) return 'failed';
    return 'cors-opaque';
  }
}

export const fiveFiveGmsAdapter: GameSourceAdapter = {
  meta: {
    id: '55gms',
    label: '55GMS',
    labelJa: '55GMS（外部）',
    shortBadge: '55GMS',
    description:
      'External 55GMS web game catalog (~525 titles) fetched strictly via runtime URL without bundling any AGPL-3.0 code or assets.',
    descriptionJa:
      '外部 55GMS ゲームカタログ（約525本）。AGPL-3.0 境界厳守のためコード・JSONは同梱せず、実行時にURL取得のみ行い隔離 iframe で再生します。',
    isExternal: true,
    defaultEnabled: true,
    defaultEndpoint: FIVE_FIVE_GMS_DEFAULT_ENDPOINT,
    endpointHint: FIVE_FIVE_GMS_DEFAULT_ENDPOINT,
    rightsNotice:
      'External third-party catalog (55GMS, AGPL-3.0 upstream — accessed strictly via runtime URLs only). Game rights are not guaranteed by GlassiumOS.',
    rightsNoticeJa:
      '外部サードパーティカタログ（55GMS・AGPL-3.0 プロジェクトのランタイム URL 参照のみ、ソース/アセット非同梱）。掲載ゲームの権利は GlassiumOS では保証されません。',
    badgeColor: '#f472b6',
  },
  cacheTtlMs: FIVE_FIVE_GMS_CACHE_TTL_MS,

  async fetchCatalog({ endpoint, signal }) {
    const resolvedEndpoint = sanitizeHttpsUrl(endpoint) || FIVE_FIVE_GMS_DEFAULT_ENDPOINT;

    const res = await fetch(resolvedEndpoint, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      signal: buildTimeoutSignal(signal, 12000),
    });

    if (!res.ok) {
      throw new Error(`55GMS catalog HTTP ${res.status}`);
    }

    const json = (await res.json()) as unknown;
    if (!Array.isArray(json) || json.length === 0) {
      throw new Error('55GMS returned an empty or invalid catalog');
    }

    const items: NormalizedGameEntry[] = [];
    const seenIds = new Set<string>();
    let droppedCount = 0;

    for (const raw of json as FiveFiveGmsRawItem[]) {
      if (!raw || typeof raw !== 'object') {
        droppedCount += 1;
        continue;
      }

      const title =
        (typeof raw.name === 'string' && raw.name.trim()) ||
        (typeof raw.title === 'string' && raw.title.trim()) ||
        '';
      if (!title || NON_GAME_TITLE_PATTERN.test(title)) {
        droppedCount += 1;
        continue;
      }

      const author = typeof raw.author === 'string' && raw.author.trim() ? raw.author.trim() : undefined;
      const rawUrl =
        (typeof raw.url === 'string' && raw.url.trim()) ||
        (typeof raw.link === 'string' && raw.link.trim()) ||
        '';

      let primaryUrl: string | undefined;
      let directMirrorUrl: string | undefined;
      let linkParam: string | undefined;

      if (rawUrl) {
        if (rawUrl.startsWith('/')) {
          if (rawUrl.includes('..')) {
            droppedCount += 1;
            continue;
          }
          primaryUrl = sanitizeHttpsUrl(`${FIVE_FIVE_GMS_HOST_ORIGIN}${rawUrl}`);
          if (primaryUrl) {
            linkParam = extractLinkParam(primaryUrl);
            if (linkParam && isSimpleFolderSlug(linkParam)) {
              directMirrorUrl = sanitizeHttpsUrl(
                `${FIVE_FIVE_GMS_HOST_ORIGIN}/misc/${encodeURIComponent(linkParam)}/`
              );
            }
          }
        } else {
          const safeAbs = sanitizeHttpsUrl(rawUrl);
          if (!safeAbs) {
            droppedCount += 1;
            continue;
          }
          try {
            const parsedHost = new URL(safeAbs).hostname;
            if (NON_GAME_HOST_PATTERN.test(parsedHost)) {
              droppedCount += 1;
              continue;
            }
          } catch {
            droppedCount += 1;
            continue;
          }
          primaryUrl = safeAbs;
        }
      } else {
        // Entries omitting `url` in 55GMS g.json derive their play slug from `/misc/<slug>/` in `image`
        const derivedSlug = extractMiscSlugFromImage(raw.image);
        if (!derivedSlug) {
          droppedCount += 1;
          continue;
        }
        linkParam = derivedSlug;
        const params = new URLSearchParams();
        params.set('title', title);
        if (author) params.set('author', author);
        params.set('link', derivedSlug);
        primaryUrl = sanitizeHttpsUrl(`${FIVE_FIVE_GMS_HOST_ORIGIN}/misc/play/?${params.toString()}`);
        if (isSimpleFolderSlug(derivedSlug)) {
          directMirrorUrl = sanitizeHttpsUrl(
            `${FIVE_FIVE_GMS_HOST_ORIGIN}/misc/${encodeURIComponent(derivedSlug)}/`
          );
        }
      }

      const mirrorUrls = uniqueValidHttpsUrls([primaryUrl, directMirrorUrl]);
      if (mirrorUrls.length === 0) {
        droppedCount += 1;
        continue;
      }

      const baseId = slugifyId(linkParam && isSimpleFolderSlug(linkParam) ? linkParam : title);
      if (!baseId) {
        droppedCount += 1;
        continue;
      }
      let sourceGameId = baseId;
      let suffix = 2;
      while (seenIds.has(sourceGameId)) {
        sourceGameId = `${baseId}-${suffix}`;
        suffix += 1;
      }
      seenIds.add(sourceGameId);

      const thumbnailUrl = resolveThumbnailUrl(raw.image);
      const category = inferFiveFiveGmsCategory(title, sourceGameId);
      const engineType = inferFiveFiveGmsEngine(title, linkParam);
      const isPopular = POPULAR_SLUGS.has(sourceGameId) || POPULAR_SLUGS.has(slugifyId(title));
      const tags: string[] = ['55GMS', category];
      if (engineType !== 'HTML5') tags.push(engineType);
      if (isPopular) tags.push('popular');

      items.push({
        uid: `55gms:${sourceGameId}`,
        sourceId: '55gms',
        sourceGameId,
        title,
        slug: slugifyId(title) || sourceGameId,
        category,
        rawCategory: engineType !== 'HTML5' ? engineType : category,
        thumbnailUrl,
        embedUrl: mirrorUrls[0],
        mirrorUrls,
        playMode: 'iframe-url',
        status: isPopular ? 'popular' : null,
        engineType,
        shortDescription: author
          ? `${category} web game by ${author} (external 55GMS catalog).`
          : `${category} web game from external 55GMS catalog.`,
        shortDescriptionJa: author
          ? `${author} 作・外部 55GMS の ${category} Web ゲーム。`
          : `外部ソース 55GMS の ${category} Web ゲーム。`,
        fullDescription: `Referenced strictly by runtime URL from the external 55GMS catalog (no AGPL-3.0 code or assets bundled). Runs inside a sandboxed cross-origin iframe without allow-same-origin.`,
        fullDescriptionJa: `外部 55GMS カタログから実行時に URL のみ参照して配信します（AGPL-3.0 ソース/アセットは非同梱）。親オリジン権限なしの隔離 iframe（allow-same-origin 無効）で実行されます。`,
        controls: 'Keyboard / Mouse (see in-game instructions)',
        controlsJa: 'キーボード / マウス操作（ゲーム内案内に準拠）',
        tags,
        accentHex: '#f472b6',
        isRecommended: isPopular,
      });
    }

    return {
      items,
      droppedCount,
      fetchedAt: Date.now(),
      endpointUsed: resolvedEndpoint,
    };
  },

  async resolvePlayTarget(entry, { signal }): Promise<ResolvedPlayTarget> {
    const mirrors = uniqueValidHttpsUrls([
      ...(entry.mirrorUrls || []),
      entry.embedUrl,
    ]);

    if (mirrors.length === 0) {
      return {
        kind: 'error',
        reason: 'This 55GMS entry has no valid HTTPS embed URL.',
        reasonJa: 'この 55GMS ゲームに有効な HTTPS 埋め込み URL がありません。',
      };
    }

    let softOpaqueCandidate: string | null = null;
    let softOpaqueIndex = -1;

    for (let i = 0; i < mirrors.length; i++) {
      if (signal?.aborted) {
        return {
          kind: 'error',
          reason: 'Launch cancelled.',
          reasonJa: '起動がキャンセルされました。',
        };
      }

      const candidate = mirrors[i];
      const status = await probeFiveFiveGmsUrl(candidate, signal);

      if (status === 'ok') {
        return {
          kind: 'iframe-url',
          url: candidate,
          fallbackUrls: mirrors.filter((_, idx) => idx !== i),
          reachabilityChecked: true,
        };
      }

      if (status === 'cors-opaque' && !softOpaqueCandidate) {
        softOpaqueCandidate = candidate;
        softOpaqueIndex = i;
      }
    }

    if (softOpaqueCandidate) {
      return {
        kind: 'iframe-url',
        url: softOpaqueCandidate,
        fallbackUrls: mirrors.filter((_, idx) => idx !== softOpaqueIndex),
        reachabilityChecked: false,
      };
    }

    return {
      kind: 'error',
      statusCode: 404,
      reason: `55GMS host returned HTTP errors across all ${mirrors.length} URL(s) for "${entry.title}". You can try opening it externally or switching the 55GMS endpoint in Source Settings.`,
      reasonJa: `「${entry.title}」の 55GMS 配信先（${mirrors.length} 件）がすべてエラー応答を返しました。外部リンクで確認するか、ソース設定からエンドポイントを見直してください。`,
      openExternalUrl: mirrors[0],
    };
  },
};
