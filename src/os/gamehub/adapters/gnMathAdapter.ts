// -------------------------------------------------------------------------
// GlassiumOS GameHub External Adapter: gn-math (Step 12-3)
// Catalog: https://raw.githubusercontent.com/gn-math/assets/main/zones.json
// Covers:  https://raw.githubusercontent.com/gn-math/covers/main/{file}
// HTML:    https://raw.githubusercontent.com/gn-math/html/main/{file}
// Security: Strict https:// validation, drops promotional/non-game entries
// (e.g. id < 0 Discord banners), fetches single-file HTML into an opaque
// srcDoc iframe WITHOUT allow-same-origin, enforces 20 MB size safety cap.
// -------------------------------------------------------------------------

import type { GameCategory } from '../../apps/gameHubCatalog';
import { sanitizeHttpsUrl } from '../sourceStorage';
import type { GameSourceAdapter, NormalizedGameEntry, ResolvedPlayTarget } from '../types';

export const GN_MATH_DEFAULT_ENDPOINT =
  'https://raw.githubusercontent.com/gn-math/assets/main/zones.json';
export const GN_MATH_COVERS_BASE =
  'https://raw.githubusercontent.com/gn-math/covers/main';
export const GN_MATH_HTML_BASE =
  'https://raw.githubusercontent.com/gn-math/html/main';
export const GN_MATH_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
export const GN_MATH_MAX_HTML_BYTES = 20 * 1024 * 1024; // 20 MB safety guard

interface GnMathRawZone {
  id?: number | string;
  name?: string;
  cover?: string;
  url?: string;
  author?: string;
  authorLink?: string;
  special?: string[];
  featured?: boolean;
}

const EMULATOR_SPECIAL_SET = new Set([
  'emulator',
  'n64',
  'gba',
  'nds',
  'nes',
  'psx',
  'ps1',
  'dos',
  'gb',
  'snes',
  'genesis',
]);

function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function inferGnMathCategory(name: string, specialLower: string[]): GameCategory {
  if (specialLower.includes('fnf')) return 'Rhythm';
  const hay = `${name} ${specialLower.join(' ')}`.toLowerCase();
  if (/\b(friday night|fnf|rhythm|osu|beat|music|piano|geometry dash)\b/.test(hay)) {
    return 'Rhythm';
  }
  if (/\b(fnaf|freddy|horror|granny|baldi|buckshot|backrooms|slender|scary|bendy|poppy|amnesia)\b/.test(hay)) {
    return 'Horror';
  }
  if (/\b(drift|racing|race|kart|moto|car|drive|rally|hill climb|bike|polytrack|slope|truck)\b/.test(hay)) {
    return 'Racing';
  }
  if (/\b(fps|shoot|shooter|sniper|gun|doom|quake|ultrakill|krunker|counter|half-life|wolfenstein|call of duty|combat)\b/.test(hay)) {
    return 'FPS';
  }
  if (/\b(puzzle|2048|tetris|chess|sudoku|minesweeper|wordle|portal|cut the rope|block blast|suika|solitaire|mahjong|unblock)\b/.test(hay)) {
    return 'Puzzle';
  }
  if (/\b(rpg|pokemon|pokémon|zelda|minecraft|terraria|undertale|deltarune|stardew|sandbox|simulator|tycoon|idle|clicker|craft|papas|papa's|hollow knight|celeste)\b/.test(hay)) {
    return 'RPG';
  }
  return 'Action';
}

function inferGnMathEngine(specialLower: string[]): 'HTML5' | 'Flash' | 'Emulator' {
  if (specialLower.includes('flash')) return 'Flash';
  if (specialLower.some((s) => EMULATOR_SPECIAL_SET.has(s))) return 'Emulator';
  return 'HTML5';
}

function resolveTemplateUrl(
  raw: string | undefined,
  placeholder: '{HTML_URL}' | '{COVER_URL}',
  base: string
): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.includes('..')) return undefined;
  if (trimmed.startsWith(placeholder)) {
    const suffix = trimmed.slice(placeholder.length);
    const joined = `${base}${suffix.startsWith('/') ? '' : '/'}${suffix}`;
    return sanitizeHttpsUrl(joined);
  }
  return sanitizeHttpsUrl(trimmed);
}

export const gnMathAdapter: GameSourceAdapter = {
  meta: {
    id: 'gn-math',
    label: 'gn-math',
    labelJa: 'gn-math（外部）',
    shortBadge: 'gn-math',
    description:
      'External community single-file web games (~900 titles via GitHub raw). Runs inside an opaque sandboxed srcDoc iframe without allow-same-origin.',
    descriptionJa:
      '外部コミュニティ単一 HTML ゲーム集（約900本・GitHub raw 経由）。親オリジン権限なしの隔離 srcDoc iframe（allow-same-origin 無効）で実行されます。',
    isExternal: true,
    defaultEnabled: true,
    defaultEndpoint: GN_MATH_DEFAULT_ENDPOINT,
    endpointHint: GN_MATH_DEFAULT_ENDPOINT,
    rightsNotice:
      'External third-party catalog (gn-math). Includes ports, Flash, and emulator entries; rights are not guaranteed by GlassiumOS.',
    rightsNoticeJa:
      '外部サードパーティカタログ（gn-math）です。ポート・Flash・エミュレータ作品を含み、権利は GlassiumOS では保証されません。',
    badgeColor: '#34d399',
  },
  cacheTtlMs: GN_MATH_CACHE_TTL_MS,

  async fetchCatalog({ endpoint, signal }) {
    const resolvedEndpoint = sanitizeHttpsUrl(endpoint) || GN_MATH_DEFAULT_ENDPOINT;

    const timeoutSignal =
      typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(12000) : undefined;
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
      throw new Error(`gn-math HTTP ${res.status}`);
    }

    const json = (await res.json()) as unknown;
    if (!Array.isArray(json) || json.length === 0) {
      throw new Error('gn-math returned an empty or invalid catalog');
    }

    const items: NormalizedGameEntry[] = [];
    let droppedCount = 0;

    for (const raw of json as GnMathRawZone[]) {
      if (!raw || typeof raw !== 'object') {
        droppedCount += 1;
        continue;
      }

      const numericId = typeof raw.id === 'number' ? raw.id : Number(raw.id);
      if (!Number.isFinite(numericId) || numericId < 0) {
        // Drops promotional / banner entries such as id: -1 (Discord invite)
        droppedCount += 1;
        continue;
      }

      const title = typeof raw.name === 'string' ? raw.name.trim() : '';
      const rawUrl = typeof raw.url === 'string' ? raw.url.trim() : '';

      // Only accept genuine single-file HTML entries ({HTML_URL}/... or https://.../*.html)
      const isTemplateHtml = rawUrl.startsWith('{HTML_URL}');
      const embedUrl = resolveTemplateUrl(rawUrl, '{HTML_URL}', GN_MATH_HTML_BASE);
      if (
        !title ||
        !embedUrl ||
        (!isTemplateHtml && !/\.html?(\?.*)?$/i.test(embedUrl))
      ) {
        droppedCount += 1;
        continue;
      }

      const specialRaw = Array.isArray(raw.special)
        ? raw.special.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        : [];
      const specialLower = specialRaw.map((s) => s.trim().toLowerCase());

      // Drop pure non-game utility entries if marked strictly as tools
      if (specialLower.includes('tools') && specialLower.length === 1) {
        droppedCount += 1;
        continue;
      }

      const category = inferGnMathCategory(title, specialLower);
      const engineType = inferGnMathEngine(specialLower);
      const thumbnailUrl = resolveTemplateUrl(raw.cover, '{COVER_URL}', GN_MATH_COVERS_BASE);
      const sourceGameId = String(numericId);
      const author = typeof raw.author === 'string' && raw.author.trim() ? raw.author.trim() : undefined;

      const tags: string[] = ['gn-math', category];
      for (const sp of specialLower.slice(0, 3)) {
        if (!tags.includes(sp)) tags.push(sp);
      }
      if (raw.featured) tags.push('popular');

      const rawCategory =
        engineType === 'Emulator'
          ? 'Emulator'
          : engineType === 'Flash'
          ? 'Flash'
          : specialRaw[0] || category;

      items.push({
        uid: `gn-math:${sourceGameId}`,
        sourceId: 'gn-math',
        sourceGameId,
        title,
        slug: slugifyTitle(title) || `zone-${sourceGameId}`,
        category,
        rawCategory,
        thumbnailUrl,
        embedUrl,
        mirrorUrls: [embedUrl],
        playMode: 'singlefile-srcdoc',
        status: raw.featured ? 'popular' : null,
        engineType,
        shortDescription: author
          ? `${rawCategory} game by ${author} (gn-math external single-file).`
          : `${rawCategory} web game from external gn-math catalog.`,
        shortDescriptionJa: author
          ? `${author} 作・外部 gn-math 単一 HTML ゲーム（${rawCategory}）。`
          : `外部ソース gn-math の単一 HTML ゲーム（${rawCategory}）。`,
        fullDescription: `Hosted externally via gn-math GitHub raw repository. Loaded as an isolated single-file HTML inside an opaque sandboxed iframe without allow-same-origin.${
          engineType === 'Emulator'
            ? ' Note: Emulator/ROM title — rights are not guaranteed by GlassiumOS.'
            : ''
        }`,
        fullDescriptionJa: `外部ソース gn-math（GitHub raw）から単一 HTML として取得し、親オリジン権限なしの隔離 iframe（allow-same-origin 無効）で実行します。${
          engineType === 'Emulator'
            ? ' ※エミュレータ/ROM 系タイトルを含みます。権利は GlassiumOS では保証されません。'
            : ''
        }`,
        controls: 'Keyboard / Mouse (see in-game instructions)',
        controlsJa: 'キーボード / マウス操作（ゲーム内案内に準拠）',
        tags,
        accentHex: '#34d399',
        isRecommended: Boolean(raw.featured),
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
    const safeUrl = sanitizeHttpsUrl(entry.embedUrl);
    if (!safeUrl) {
      return {
        kind: 'error',
        reason: 'This gn-math entry has an invalid or insecure URL.',
        reasonJa: 'この gn-math ゲームの URL が無効または安全ではないため起動できません。',
      };
    }

    try {
      const timeoutSignal =
        typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(20000) : undefined;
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
          reason: `gn-math HTML host returned HTTP ${res.status}. The file may have been moved or rate-limited.`,
          reasonJa: `gn-math の HTML 取得先が HTTP ${res.status} を返しました。ファイル移動または一時制限の可能性があります。`,
          openExternalUrl: safeUrl,
        };
      }

      const contentLengthHeader = res.headers.get('content-length');
      const declaredBytes = contentLengthHeader ? Number(contentLengthHeader) : 0;
      if (Number.isFinite(declaredBytes) && declaredBytes > GN_MATH_MAX_HTML_BYTES) {
        return {
          kind: 'error',
          reason: `This single-file HTML exceeds the ${(GN_MATH_MAX_HTML_BYTES / 1024 / 1024).toFixed(0)} MB in-browser safety limit (${(declaredBytes / 1024 / 1024).toFixed(1)} MB).`,
          reasonJa: `この単一 HTML は安全上限（${(GN_MATH_MAX_HTML_BYTES / 1024 / 1024).toFixed(0)} MB）を超過しています（${(declaredBytes / 1024 / 1024).toFixed(1)} MB）。`,
          openExternalUrl: safeUrl,
        };
      }

      const html = await res.text();
      if (!html.trim()) {
        return {
          kind: 'error',
          reason: 'gn-math returned an empty HTML payload.',
          reasonJa: 'gn-math から空の HTML が返されました。',
          openExternalUrl: safeUrl,
        };
      }

      if (html.length > GN_MATH_MAX_HTML_BYTES) {
        return {
          kind: 'error',
          reason: `Fetched HTML exceeded the ${(GN_MATH_MAX_HTML_BYTES / 1024 / 1024).toFixed(0)} MB safety limit.`,
          reasonJa: `取得した HTML が安全上限（${(GN_MATH_MAX_HTML_BYTES / 1024 / 1024).toFixed(0)} MB）を超過しました。`,
          openExternalUrl: safeUrl,
        };
      }

      return {
        kind: 'srcdoc',
        html,
        sourceUrl: safeUrl,
      };
    } catch {
      if (signal?.aborted) {
        return {
          kind: 'error',
          reason: 'Launch cancelled.',
          reasonJa: '起動がキャンセルされました。',
        };
      }
      return {
        kind: 'error',
        reason: 'Could not download gn-math single-file HTML (network timeout or host unreachable).',
        reasonJa: 'gn-math の単一 HTML を取得できませんでした（通信タイムアウトまたは接続不可）。',
        openExternalUrl: safeUrl,
      };
    }
  },
};
