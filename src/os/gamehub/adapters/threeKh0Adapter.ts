// -------------------------------------------------------------------------
// GlassiumOS GameHub External Adapter: 3kh0 (Step 12-3)
// Primary Catalog: https://raw.githubusercontent.com/3kh0/3kh0-lite/main/config/games.json
// Asset Tree:      https://api.github.com/repos/Nailington/3kh0-assets/git/trees/fixy
// Mirrors:         3kh0.github.io / rawcdn.githack.com (3kh0-lite & Nailington/3kh0-assets)
// Security:        Strict https:// validation, path-traversal rejection, GET-only mirror
//                  probing (rawcdn.githack.com returns 403 on HEAD), opaque cross-origin
//                  iframe WITHOUT allow-same-origin.
// -------------------------------------------------------------------------

import type { GameCategory } from '../../apps/gameHubCatalog';
import { buildVerifiedDirectSwfEntries } from '../flashSwfCatalog';
import { sanitizeHttpsUrl } from '../sourceStorage';
import type { GameSourceAdapter, NormalizedGameEntry, ResolvedPlayTarget } from '../types';

export const THREE_KH0_DEFAULT_ENDPOINT =
  'https://raw.githubusercontent.com/3kh0/3kh0-lite/main/config/games.json';
export const THREE_KH0_ASSETS_TREE_ENDPOINT =
  'https://api.github.com/repos/Nailington/3kh0-assets/git/trees/fixy';

export const THREE_KH0_PAGES_BASE = 'https://3kh0.github.io';
export const THREE_KH0_LITE_CDN_BASE = 'https://rawcdn.githack.com/3kh0/3kh0-lite/main';
export const THREE_KH0_LITE_IMG_BASE = 'https://cdn.jsdelivr.net/gh/3kh0/3kh0-lite@main';
export const THREE_KH0_ASSETS_CDN_BASE = 'https://rawcdn.githack.com/Nailington/3kh0-assets/fixy';

export const THREE_KH0_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

interface ThreeKh0LiteRawItem {
  title?: string;
  name?: string;
  link?: string;
  url?: string;
  imgSrc?: string;
  image?: string;
  directory?: string;
  root?: string;
  main?: string;
}

interface GitHubTreeEntry {
  path?: string;
  type?: string;
}

interface GitHubTreeResponse {
  tree?: GitHubTreeEntry[];
}

const IGNORED_ASSET_DIRS = new Set([
  '.github',
  '.git',
  'node_modules',
  'css',
  'js',
  'img',
  'images',
  'assets',
  'meta',
  'misc',
  'config',
  'scripts',
  'styles',
]);

const KNOWN_DISPLAY_TITLES: Record<string, string> = {
  '1v1lol': '1v1.LOL',
  '1v1space': '1v1.space',
  '2048-multitask': '2048 Multitask',
  '10-minutes-till-dawn': '10 Minutes Till Dawn',
  'a-dance-of-fire-and-ice': 'A Dance of Fire and Ice',
  adarkroom: 'A Dark Room',
  alienhominid: 'Alien Hominid',
  awesometanks2: 'Awesome Tanks 2',
  bitlife: 'BitLife',
  'cluster-rush': 'Cluster Rush',
  'cookie-clicker': 'Cookie Clicker',
  'crossy-road': 'Crossy Road',
  'csgo-clicker': 'CSGO Clicker',
  'death-run-3d': 'Death Run 3D',
  'drive-mad': 'Drive Mad',
  eaglercraft: 'Eaglercraft',
  fnaf: 'Five Nights at Freddy\'s',
  'fnaf-2': 'FNAF 2',
  'fnaf-3': 'FNAF 3',
  'fnaf-4': 'FNAF 4',
  fnf: 'Friday Night Funkin\'',
  'friday-night-funkin': 'Friday Night Funkin\'',
  'geometry-dash': 'Geometry Dash',
  'getaway-shootout': 'Getaway Shootout',
  hexgl: 'HexGL',
  'idle-breakout': 'Idle Breakout',
  'just-fall': 'JustFall.LOL',
  krunker: 'Krunker',
  minecraft: 'Eaglercraft',
  'monkey-mart': 'Monkey Mart',
  'moto-x3m': 'Moto X3M',
  'paper-io-2': 'Paper.io 2',
  'retro-bowl': 'Retro Bowl',
  'rooftop-snipers': 'Rooftop Snipers',
  'run-3': 'Run 3',
  'shell-shockers': 'Shell Shockers',
  slope: 'Slope',
  'slope-2': 'Slope 2',
  'smash-karts': 'Smash Karts',
  'snow-rider-3d': 'Snow Rider 3D',
  'stickman-hook': 'Stickman Hook',
  'subway-surfers': 'Subway Surfers',
  'super-mario-64': 'Super Mario 64',
  'temple-run-2': 'Temple Run 2',
  'tiny-fishing': 'Tiny Fishing',
  'tunnel-rush': 'Tunnel Rush',
  'vex-3': 'Vex 3',
  'vex-4': 'Vex 4',
  'vex-5': 'Vex 5',
  'vex-6': 'Vex 6',
  'vex-7': 'Vex 7',
  'worlds-hardest-game': 'World\'s Hardest Game',
};

const POPULAR_SLUGS = new Set([
  '2048',
  'slope',
  'retro-bowl',
  '1v1lol',
  'cookie-clicker',
  'drive-mad',
  'subway-surfers',
  'minecraft',
  'eaglercraft',
  'geometry-dash',
  'bitlife',
  'moto-x3m',
  'run-3',
  'tunnel-rush',
  'stickman-hook',
  'fnaf',
  'fnaf-2',
  'fnf',
  'rooftop-snipers',
  'cluster-rush',
  'smash-karts',
  'monkey-mart',
]);

function normalizeRelativePath(raw: string | undefined): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('..') || /^[a-z]+:/i.test(cleaned)) {
    return undefined;
  }
  return cleaned;
}

function slugifyId(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
}

function formatDirTitle(dir: string): string {
  const lower = dir.toLowerCase();
  if (KNOWN_DISPLAY_TITLES[lower]) return KNOWN_DISPLAY_TITLES[lower];
  return dir
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .replace(/\b(2d|3d|io|fps|rpg|fnf|fnaf|gb|gba|nes|snes|n64|ps1|lol)\b/gi, (m) =>
      m.toUpperCase()
    );
}

function inferThreeKh0Category(title: string, slug: string): GameCategory {
  const hay = `${title} ${slug}`.toLowerCase();
  if (/\b(fnf|friday night|rhythm|dance of fire|osu|beat|piano|geometry dash|music)\b/.test(hay)) {
    return 'Rhythm';
  }
  if (/\b(fnaf|freddy|horror|granny|baldi|backrooms|slender|scary|zombie|evil|nightmare)\b/.test(hay)) {
    return 'Horror';
  }
  if (
    /\b(drift|rac|kart|moto|car|drive|rally|bike|slope|truck|hexgl|highway|traffic|parkour|run 3|tunnel rush|snow rider|temple run|subway)\b/.test(
      hay
    )
  ) {
    return 'Racing';
  }
  if (
    /\b(1v1|fps|shoot|sniper|gun|doom|quake|krunker|tank|combat|warfare|csgo|shell shocker|rooftop|bullet|strike|gunspin)\b/.test(
      hay
    )
  ) {
    return 'FPS';
  }
  if (
    /\b(2048|9007199254740992|puzzle|tetris|chess|sudoku|minesweeper|wordle|solitaire|mahjong|portal|cut the rope|align|connect|bloxorz|unblock|clicker|idle|cookie|achievement|tiny fishing|flappy|stack)\b/.test(
      hay
    )
  ) {
    return 'Puzzle';
  }
  if (
    /\b(rpg|minecraft|eaglercraft|pokemon|zelda|dark room|bitlife|sandbox|simulator|tycoon|craft|papas|papa's|retro|mario|sonic|emulator|webretro|ages of conflict|dogeminer)\b/.test(
      hay
    )
  ) {
    return 'RPG';
  }
  return 'Action';
}

function inferThreeKh0Engine(title: string, slug: string): 'HTML5' | 'Flash' | 'Emulator' {
  const hay = `${title} ${slug}`.toLowerCase();
  if (/\b(webretro|gba|nds|nes|snes|n64|emulator|mario 64|pokemon)\b/.test(hay)) {
    return 'Emulator';
  }
  if (/\b(flash|papas|papa's|alien hominid|bloons|riddle school|henry stickmin|learntofly|learn to fly|achievement unlocked)\b/.test(hay)) {
    return 'Flash';
  }
  return 'HTML5';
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

/**
 * Probes a single mirror URL using HTTP GET (never HEAD, because rawcdn.githack.com
 * returns HTTP 403 on HEAD requests while serving 200 text/html on GET).
 * Immediately cancels response body streaming once status & content-type are verified.
 */
async function probeThreeKh0Mirror(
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

    // Abort body stream right away to avoid downloading multi-MB files during probe
    try {
      await res.body?.cancel();
    } catch {
      // ignore cancel errors
    }

    if (!res.ok) return 'failed';
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    // Reject obvious error/text responses masquerading as HTML pages
    if (ct && !ct.includes('text/html') && !ct.includes('application/xhtml')) {
      return 'failed';
    }
    return 'ok';
  } catch {
    if (signal?.aborted) return 'failed';
    // CORS restriction on a cross-origin host throws TypeError on mode:'cors' fetch
    // even when iframe embedding succeeds directly.
    return 'cors-opaque';
  }
}

export const threeKh0Adapter: GameSourceAdapter = {
  meta: {
    id: '3kh0',
    label: '3kh0',
    labelJa: '3kh0（外部ミラー）',
    shortBadge: '3kh0',
    description:
      'External community 3kh0 web game library (~290 titles via 3kh0-lite + Nailington/3kh0-assets) with automatic multi-mirror failover.',
    descriptionJa:
      '外部コミュニティ 3kh0 ゲームライブラリ（3kh0-lite + Nailington/3kh0-assets 約290本）。複数ミラーの自動到達確認とフェイルオーバーに対応しています。',
    isExternal: true,
    defaultEnabled: true,
    defaultEndpoint: THREE_KH0_DEFAULT_ENDPOINT,
    endpointHint: THREE_KH0_DEFAULT_ENDPOINT,
    rightsNotice:
      'External third-party community mirrors (3kh0 / 3kh0-assets). Rights to listed web games are not guaranteed by GlassiumOS.',
    rightsNoticeJa:
      '外部サードパーティミラー（3kh0 / 3kh0-assets）です。掲載ゲームの権利は GlassiumOS では保証されません。',
    badgeColor: '#fb923c',
  },
  cacheTtlMs: THREE_KH0_CACHE_TTL_MS,

  async fetchCatalog({ endpoint, signal }) {
    const resolvedEndpoint = sanitizeHttpsUrl(endpoint) || THREE_KH0_DEFAULT_ENDPOINT;
    const isDefaultEndpoint = resolvedEndpoint === THREE_KH0_DEFAULT_ENDPOINT;

    // Fetch primary 3kh0-lite JSON and optional Nailington/3kh0-assets directory tree in parallel
    const [liteResult, treeResult] = await Promise.allSettled([
      fetch(resolvedEndpoint, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        signal: buildTimeoutSignal(signal, 12000),
      }).then(async (res) => {
        if (!res.ok) throw new Error(`3kh0 catalog HTTP ${res.status}`);
        return (await res.json()) as unknown;
      }),
      isDefaultEndpoint
        ? fetch(THREE_KH0_ASSETS_TREE_ENDPOINT, {
            method: 'GET',
            mode: 'cors',
            credentials: 'omit',
            signal: buildTimeoutSignal(signal, 9000),
          }).then(async (res) => {
            if (!res.ok) return [] as string[];
            const data = (await res.json()) as GitHubTreeResponse;
            if (!Array.isArray(data.tree)) return [] as string[];
            return data.tree
              .filter(
                (entry): entry is { path: string; type: 'tree' } =>
                  entry.type === 'tree' &&
                  typeof entry.path === 'string' &&
                  entry.path.length > 0 &&
                  !entry.path.startsWith('.') &&
                  !entry.path.includes('/') &&
                  !entry.path.includes('..') &&
                  !IGNORED_ASSET_DIRS.has(entry.path.toLowerCase())
              )
              .map((entry) => entry.path);
          })
        : Promise.resolve([] as string[]),
    ]);

    const rawLiteList =
      liteResult.status === 'fulfilled' && Array.isArray(liteResult.value)
        ? (liteResult.value as ThreeKh0LiteRawItem[])
        : [];
    const assetDirList = treeResult.status === 'fulfilled' ? treeResult.value : [];

    if (rawLiteList.length === 0 && assetDirList.length === 0) {
      const reason =
        liteResult.status === 'rejected'
          ? liteResult.reason instanceof Error
            ? liteResult.reason.message
            : String(liteResult.reason)
          : '3kh0 returned an empty catalog';
      throw new Error(reason);
    }

    const assetDirMap = new Map<string, string>();
    for (const dir of assetDirList) {
      assetDirMap.set(dir.toLowerCase(), dir);
    }

    const items: NormalizedGameEntry[] = [];
    const coveredDirKeys = new Set<string>();
    const seenIds = new Set<string>();
    let droppedCount = 0;

    // 1. Parse primary 3kh0-lite curated entries (title + link + verified thumbnail + multi-mirror)
    for (const raw of rawLiteList) {
      if (!raw || typeof raw !== 'object') {
        droppedCount += 1;
        continue;
      }

      const title =
        (typeof raw.title === 'string' && raw.title.trim()) ||
        (typeof raw.name === 'string' && raw.name.trim()) ||
        '';
      const rawLink =
        (typeof raw.link === 'string' && raw.link.trim()) ||
        (typeof raw.url === 'string' && raw.url.trim()) ||
        '';

      if (!title || !rawLink) {
        droppedCount += 1;
        continue;
      }

      const relLink = normalizeRelativePath(rawLink);
      const absoluteLink = !relLink ? sanitizeHttpsUrl(rawLink) : undefined;
      if (!relLink && !absoluteLink) {
        droppedCount += 1;
        continue;
      }

      // Extract project directory & entry file if path follows projects/<dir>/<entry>
      const projMatch = relLink ? relLink.match(/^projects\/([^/]+)\/(.+)$/) : null;
      const dirName = projMatch?.[1] || raw.directory || raw.root;
      const entryFile = projMatch?.[2] || raw.main || 'index.html';
      const dirKey = dirName ? dirName.toLowerCase() : '';
      const matchedAssetDir = dirKey ? assetDirMap.get(dirKey) : undefined;

      const mirrorUrls = uniqueValidHttpsUrls(
        relLink
          ? [
              `${THREE_KH0_PAGES_BASE}/${relLink}`,
              `${THREE_KH0_LITE_CDN_BASE}/${relLink}`,
              matchedAssetDir
                ? `${THREE_KH0_ASSETS_CDN_BASE}/${encodeURIComponent(matchedAssetDir)}/${entryFile}`
                : undefined,
            ]
          : [absoluteLink]
      );

      if (mirrorUrls.length === 0) {
        droppedCount += 1;
        continue;
      }

      const sourceGameId = slugifyId(dirName || title);
      if (!sourceGameId || seenIds.has(sourceGameId)) {
        droppedCount += 1;
        continue;
      }
      seenIds.add(sourceGameId);
      if (dirKey) coveredDirKeys.add(dirKey);

      const rawImg =
        (typeof raw.imgSrc === 'string' && raw.imgSrc.trim()) ||
        (typeof raw.image === 'string' && raw.image.trim()) ||
        '';
      const relImg = normalizeRelativePath(rawImg);
      const thumbnailUrl = relImg
        ? sanitizeHttpsUrl(`${THREE_KH0_LITE_IMG_BASE}/${relImg}`)
        : sanitizeHttpsUrl(rawImg);

      const category = inferThreeKh0Category(title, sourceGameId);
      const engineType = inferThreeKh0Engine(title, sourceGameId);
      const isPopular = POPULAR_SLUGS.has(sourceGameId);
      const tags: string[] = ['3kh0', category];
      if (engineType !== 'HTML5') tags.push(engineType);
      if (isPopular) tags.push('popular');

      items.push({
        uid: `3kh0:${sourceGameId}`,
        sourceId: '3kh0',
        sourceGameId,
        title,
        slug: sourceGameId,
        category,
        rawCategory: engineType !== 'HTML5' ? engineType : category,
        thumbnailUrl,
        embedUrl: mirrorUrls[0],
        mirrorUrls,
        playMode: 'iframe-url',
        status: isPopular ? 'popular' : null,
        engineType,
        shortDescription: `${category} web game from external 3kh0 library (${mirrorUrls.length} mirrors).`,
        shortDescriptionJa: `外部ソース 3kh0 の ${category} Web ゲーム（${mirrorUrls.length} ミラー対応）。`,
        fullDescription: `Hosted across external 3kh0 community mirrors (3kh0.github.io & GitHack CDN). Automatically verifies mirror reachability via HTTP GET and runs in an isolated cross-origin iframe without allow-same-origin.`,
        fullDescriptionJa: `外部 3kh0 コミュニティミラー（3kh0.github.io / GitHack CDN）から配信されます。起動時に HTTP GET で応答するミラーを自動選択し、親オリジン権限なしの隔離 iframe（allow-same-origin 無効）で実行します。`,
        controls: 'Keyboard / Mouse (see in-game instructions)',
        controlsJa: 'キーボード / マウス操作（ゲーム内案内に準拠）',
        tags,
        accentHex: '#fb923c',
        isRecommended: isPopular,
      });
    }

    // 2. Append additional titles discovered in Nailington/3kh0-assets/fixy
    for (const dir of assetDirList) {
      const dirKey = dir.toLowerCase();
      if (coveredDirKeys.has(dirKey)) continue;

      const sourceGameId = slugifyId(dir);
      if (!sourceGameId || seenIds.has(sourceGameId)) continue;
      seenIds.add(sourceGameId);

      const title = formatDirTitle(dir);
      const encodedDir = encodeURIComponent(dir);
      const mirrorUrls = uniqueValidHttpsUrls([
        `${THREE_KH0_ASSETS_CDN_BASE}/${encodedDir}/index.html`,
        `${THREE_KH0_PAGES_BASE}/projects/${encodedDir}/index.html`,
      ]);
      if (mirrorUrls.length === 0) {
        droppedCount += 1;
        continue;
      }

      const category = inferThreeKh0Category(title, sourceGameId);
      const engineType = inferThreeKh0Engine(title, sourceGameId);
      const isPopular = POPULAR_SLUGS.has(sourceGameId);
      const tags: string[] = ['3kh0', '3kh0-assets', category];
      if (engineType !== 'HTML5') tags.push(engineType);
      if (isPopular) tags.push('popular');

      items.push({
        uid: `3kh0:${sourceGameId}`,
        sourceId: '3kh0',
        sourceGameId,
        title,
        slug: sourceGameId,
        category,
        rawCategory: engineType !== 'HTML5' ? engineType : category,
        embedUrl: mirrorUrls[0],
        mirrorUrls,
        playMode: 'iframe-url',
        status: isPopular ? 'popular' : null,
        engineType,
        shortDescription: `${category} web game from external 3kh0-assets archive (${mirrorUrls.length} mirrors).`,
        shortDescriptionJa: `外部ソース 3kh0-assets の ${category} Web ゲーム（${mirrorUrls.length} ミラー対応）。`,
        fullDescription: `Hosted externally via 3kh0-assets GitHack CDN with automatic failover to 3kh0.github.io. Runs inside a sandboxed cross-origin iframe without allow-same-origin.`,
        fullDescriptionJa: `外部 3kh0-assets（GitHack CDN / 3kh0.github.io ミラー）から配信され、親オリジン権限なしの隔離 iframe（allow-same-origin 無効）で実行します。`,
        controls: 'Keyboard / Mouse (see in-game instructions)',
        controlsJa: 'キーボード / マウス操作（ゲーム内案内に準拠）',
        tags,
        accentHex: '#fb923c',
        isRecommended: isPopular,
      });
    }

    // Append verified direct .swf Flash mirrors (HTML5 always outranks Flash in mirrorUnifier)
    const swfEntries = buildVerifiedDirectSwfEntries();
    items.push(...swfEntries);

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
        reason: 'This 3kh0 entry does not have a valid HTTPS mirror URL.',
        reasonJa: 'この 3kh0 ゲームに有効な HTTPS ミラー URL が設定されていません。',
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
      const status = await probeThreeKh0Mirror(candidate, signal);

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
      reason: `All ${mirrors.length} configured 3kh0 mirrors returned HTTP errors for "${entry.title}". You can try opening the primary mirror in a new tab or updating the 3kh0 endpoint in Source Settings.`,
      reasonJa: `「${entry.title}」の全 ${mirrors.length} 個の 3kh0 ミラーが応答エラーを返しました。ソース設定からエンドポイントを変更するか、外部リンクで状態を確認してください。`,
      openExternalUrl: mirrors[0],
    };
  },
};
