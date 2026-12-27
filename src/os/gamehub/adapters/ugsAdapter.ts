// -------------------------------------------------------------------------
// GlassiumOS GameHub External Adapter: UGS / Ultimate Game Stash (Step 12-3)
// Tree API (1-call): https://api.github.com/repos/bubbls/ugs-singlefile/git/trees/main?recursive=1
// Primary CDN:       https://cdn.jsdelivr.net/gh/bubbls/ugs-singlefile@main/{path}
// Failover Raw:      https://raw.githubusercontent.com/bubbls/ugs-singlefile/main/{path}
//
// Security & Performance:
//   - Single GitHub Git Trees API call cached for 24 hours in compact quota-safe storage.
//   - Drops repository helper/wrapper files (root templates, npm/esm/unpkg/skypack/altsingle).
//   - Records exact `sizeBytes` so GameHub warns on heavy (>2 MB / >10 MB) single-file HTMLs.
//   - Tags Emulator/ROM and Flash entries explicitly with rights notices.
//   - Fetches single-file HTML into opaque `srcDoc` iframe WITHOUT `allow-same-origin`
//     with a 25 MB hard safety cap and automatic jsDelivr -> GitHub Raw failover.
// -------------------------------------------------------------------------

import type { GameCategory } from '../../apps/gameHubCatalog';
import { sanitizeHttpsUrl } from '../sourceStorage';
import type { GameSourceAdapter, NormalizedGameEntry, ResolvedPlayTarget } from '../types';

export const UGS_DEFAULT_ENDPOINT =
  'https://api.github.com/repos/bubbls/ugs-singlefile/git/trees/main?recursive=1';
export const UGS_JSDELIVR_BASE = 'https://cdn.jsdelivr.net/gh/bubbls/ugs-singlefile@main';
export const UGS_RAW_BASE = 'https://raw.githubusercontent.com/bubbls/ugs-singlefile/main';
export const UGS_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours (protects GitHub unauthenticated quota)
export const UGS_WARN_BYTES = 2 * 1024 * 1024; // 2 MB badge threshold
export const UGS_HEAVY_BYTES = 10 * 1024 * 1024; // 10 MB strong warning threshold
export const UGS_MAX_HTML_BYTES = 25 * 1024 * 1024; // 25 MB hard in-browser safety cap

interface GitHubTreeBlob {
  path?: string;
  type?: string;
  size?: number;
}

interface GitHubTreeResponse {
  tree?: GitHubTreeBlob[];
  truncated?: boolean;
}

const IGNORED_UGS_FILES = new Set([
  'altsingle.html',
  'codeorg.html',
  'codeorn.html',
  'esm.html',
  'npm.html',
  'skypack.html',
  'unpkg.html',
  'index.html',
  'aasinglefile.html',
  'offline.html',
]);

const EMULATOR_FILENAME_RE =
  /(^|[^a-z])(nes|snes|gba|gbc|gb|nds|n64|psx|ps1|psp|sega|genesis|smd|sms|atari|mame|dosbox|webretro|emulator|rom)($|[^a-z0-9])|(nes|snes|gba|gbc|nds|n64|psx|ps1|genesis)$/i;

const FLASH_FILENAME_RE =
  /(^|[^a-z])(flash|swf|papas|bloons|riddleschool|henrystickmin|learntofly|achievementunlocked|alienhominid|run2|run3|fancy\s*pants|ageofwar|strike\s*force|swordsandsandals|ducklife|badicecream)($|[^a-z])/i;

function buildTimeoutSignal(signal: AbortSignal | undefined, ms: number): AbortSignal | undefined {
  const timeoutSignal =
    typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(ms) : undefined;
  if (signal && timeoutSignal && typeof AbortSignal.any === 'function') {
    return AbortSignal.any([signal, timeoutSignal]);
  }
  return signal || timeoutSignal;
}

function encodePathSegments(relPath: string): string {
  return relPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

function slugifyId(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
}

function formatUgsTitle(fileName: string, folder: string): string {
  let stem = fileName.replace(/\.html$/i, '').trim();
  if (folder === 'UGS-Files' && /^cl(?=[a-z0-9])/i.test(stem) && stem.length > 2) {
    stem = stem.slice(2);
  }
  // Insert spaces for camelCase, digit transitions, underscores, hyphens
  const spaced = stem
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-zA-Z])(\d)/g, '$1 $2')
    .replace(/(\d)([a-zA-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!spaced) return stem || fileName;

  const titled = spaced
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .replace(/\b(2d|3d|io|fps|rpg|fnf|fnaf|gb|gbc|gba|nes|snes|nds|n64|ps1|psx|psp|lol|vs)\b/gi, (m) =>
      m.toUpperCase()
    );

  return folder === 'offline' ? `${titled} (Offline)` : titled;
}

function inferUgsCategory(title: string, stem: string): GameCategory {
  const hay = `${title} ${stem}`.toLowerCase();
  if (/\b(fnf|friday\s*night|rhythm|osu|beat|piano|geometry\s*dash|music|dance)\b/.test(hay)) {
    return 'Rhythm';
  }
  if (/\b(fnaf|freddy|horror|granny|baldi|backrooms|slender|scary|zombie|buckshot|poppy|nightmare|resident\s*evil)\b/.test(hay)) {
    return 'Horror';
  }
  if (
    /\b(drift|rac|kart|moto|car|drive|rally|bike|slope|truck|highway|traffic|run\s*3|tunnel\s*rush|snow\s*rider|temple\s*run|subway|f\s*zero|need\s*for\s*speed|gran\s*turismo)\b/.test(
      hay
    )
  ) {
    return 'Racing';
  }
  if (
    /\b(1v1|fps|shoot|sniper|gun|doom|quake|krunker|tank|combat|warfare|csgo|shell\s*shocker|rooftop|bullet|strike|contra|metal\s*slug|duke\s*nukem|wolfenstein|halo)\b/.test(
      hay
    )
  ) {
    return 'FPS';
  }
  if (
    /\b(2048|puzzle|tetris|chess|sudoku|minesweeper|wordle|solitaire|mahjong|portal|cut\s*the\s*rope|clicker|idle|cookie|block|stack|flappy|fishing|pool|billiard|card|dr\s*mario|puyo)\b/.test(
      hay
    )
  ) {
    return 'Puzzle';
  }
  if (
    /\b(rpg|minecraft|eagler|pokemon|zelda|final\s*fantasy|chrono|earthbound|fire\s*emblem|mario|sonic|kirby|metroid|castlevania|undertale|bitlife|sandbox|simulator|tycoon|papas|plants\s*vs|pvz|adventure|survival|tower)\b/.test(
      hay
    )
  ) {
    return 'RPG';
  }
  return 'Action';
}

function inferUgsEngine(title: string, stem: string): 'HTML5' | 'Flash' | 'Emulator' {
  const cleanStem = stem.replace(/^cl/i, '');
  if (EMULATOR_FILENAME_RE.test(cleanStem) || EMULATOR_FILENAME_RE.test(title)) {
    return 'Emulator';
  }
  if (FLASH_FILENAME_RE.test(cleanStem) || FLASH_FILENAME_RE.test(title)) {
    return 'Flash';
  }
  return 'HTML5';
}

function formatMegabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function buildFailoverUrls(primaryUrl: string): string[] {
  const urls: string[] = [];
  const safePrimary = sanitizeHttpsUrl(primaryUrl);
  if (!safePrimary) return urls;
  urls.push(safePrimary);

  if (safePrimary.startsWith(`${UGS_JSDELIVR_BASE}/`)) {
    const suffix = safePrimary.slice(UGS_JSDELIVR_BASE.length);
    const rawMirror = sanitizeHttpsUrl(`${UGS_RAW_BASE}${suffix}`);
    if (rawMirror && !urls.includes(rawMirror)) urls.push(rawMirror);
  } else if (safePrimary.startsWith(`${UGS_RAW_BASE}/`)) {
    const suffix = safePrimary.slice(UGS_RAW_BASE.length);
    const cdnMirror = sanitizeHttpsUrl(`${UGS_JSDELIVR_BASE}${suffix}`);
    if (cdnMirror && !urls.includes(cdnMirror)) urls.push(cdnMirror);
  }
  return urls;
}

export const ugsAdapter: GameSourceAdapter = {
  meta: {
    id: 'ugs',
    label: 'UGS',
    labelJa: 'UGS（単一HTMLアーカイブ）',
    shortBadge: 'UGS',
    description:
      'Ultimate Game Stash single-file HTML archive (~2,900 titles via 1-call GitHub tree, 24h cache). Runs strictly in an opaque srcDoc iframe without allow-same-origin.',
    descriptionJa:
      'Ultimate Game Stash 単一 HTML アーカイブ（約2,900本・GitHub API 1回取得＋24時間キャッシュ）。親オリジン権限なしの隔離 srcDoc iframe で実行し、大容量(>2MB/>10MB)やエミュレータ系に明示バッジを付与します。',
    isExternal: true,
    defaultEnabled: true,
    defaultEndpoint: UGS_DEFAULT_ENDPOINT,
    endpointHint: UGS_DEFAULT_ENDPOINT,
    rightsNotice:
      'External third-party archive (UGS / bubbls/ugs-singlefile). Contains emulator/ROM and classic web ports; rights are not guaranteed by GlassiumOS.',
    rightsNoticeJa:
      '外部サードパーティアーカイブ（UGS / bubbls/ugs-singlefile）です。エミュレータ/ROM 系・移植作を含み、権利は GlassiumOS では保証されません。',
    badgeColor: '#facc15',
  },
  cacheTtlMs: UGS_CACHE_TTL_MS,

  async fetchCatalog({ endpoint, signal }) {
    const resolvedEndpoint = sanitizeHttpsUrl(endpoint) || UGS_DEFAULT_ENDPOINT;

    const res = await fetch(resolvedEndpoint, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      signal: buildTimeoutSignal(signal, 15000),
    });

    if (res.status === 403 || res.status === 429) {
      throw new Error(`UGS GitHub API rate-limited (HTTP ${res.status}); cached catalog will be used if available`);
    }
    if (!res.ok) {
      throw new Error(`UGS GitHub tree HTTP ${res.status}`);
    }

    const data = (await res.json()) as GitHubTreeResponse;
    const tree = Array.isArray(data.tree) ? data.tree : [];
    if (tree.length === 0) {
      throw new Error('UGS GitHub tree returned empty results');
    }

    const items: NormalizedGameEntry[] = [];
    const seenIds = new Set<string>();
    let droppedCount = 0;

    for (const blob of tree) {
      if (blob.type !== 'blob' || typeof blob.path !== 'string') continue;
      const relPath = blob.path.trim();
      if (!relPath || !/\.html$/i.test(relPath) || relPath.includes('..')) continue;

      const slashIdx = relPath.indexOf('/');
      if (slashIdx <= 0) {
        // Drop root helper templates (AASINGLEFILE.html, codeorn.html, offline.html)
        droppedCount += 1;
        continue;
      }

      const folder = relPath.slice(0, slashIdx);
      const fileName = relPath.slice(slashIdx + 1);
      if (folder !== 'UGS-Files' && folder !== 'offline') {
        droppedCount += 1;
        continue;
      }
      if (!fileName || fileName.includes('/') || IGNORED_UGS_FILES.has(fileName.toLowerCase())) {
        droppedCount += 1;
        continue;
      }

      const sizeBytes = typeof blob.size === 'number' && Number.isFinite(blob.size) && blob.size > 0
        ? blob.size
        : undefined;

      const encodedPath = encodePathSegments(relPath);
      const embedUrl = sanitizeHttpsUrl(`${UGS_JSDELIVR_BASE}/${encodedPath}`);
      if (!embedUrl) {
        droppedCount += 1;
        continue;
      }

      const stem = fileName.replace(/\.html$/i, '');
      const baseId = slugifyId(folder === 'offline' ? `offline-${stem}` : stem);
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

      const title = formatUgsTitle(fileName, folder);
      const category = inferUgsCategory(title, stem);
      const engineType = inferUgsEngine(title, stem);

      const tags: string[] = ['UGS', category];
      if (engineType !== 'HTML5') tags.push(engineType);
      if (folder === 'offline') tags.push('offline');
      if (sizeBytes && sizeBytes > UGS_HEAVY_BYTES) {
        tags.push('heavy-10mb+');
      } else if (sizeBytes && sizeBytes > UGS_WARN_BYTES) {
        tags.push('large-2mb+');
      }

      const sizeNoteEn = sizeBytes && sizeBytes > UGS_WARN_BYTES
        ? ` Single-file size: ${formatMegabytes(sizeBytes)}.`
        : '';
      const sizeNoteJa = sizeBytes && sizeBytes > UGS_WARN_BYTES
        ? ` 単一HTMLサイズ: ${formatMegabytes(sizeBytes)}。`
        : '';
      const emuNoteEn =
        engineType === 'Emulator'
          ? ' Emulator/ROM title — rights are not guaranteed by GlassiumOS.'
          : '';
      const emuNoteJa =
        engineType === 'Emulator'
          ? ' ※エミュレータ/ROM 系タイトルです。権利は GlassiumOS では保証されません。'
          : '';

      items.push({
        uid: `ugs:${sourceGameId}`,
        sourceId: 'ugs',
        sourceGameId,
        title,
        slug: slugifyId(title) || sourceGameId,
        category,
        rawCategory: engineType !== 'HTML5' ? engineType : folder === 'offline' ? 'Offline' : category,
        embedUrl,
        playMode: 'singlefile-srcdoc',
        status: null,
        engineType,
        sizeBytes,
        shortDescription: `${engineType !== 'HTML5' ? engineType : category} single-file game from UGS.${sizeNoteEn}`,
        shortDescriptionJa: `UGS 単一 HTML ゲーム（${engineType !== 'HTML5' ? engineType : category}）。${sizeNoteJa}`,
        fullDescription: `Hosted externally in bubbls/ugs-singlefile and fetched on demand into an opaque sandboxed srcDoc iframe without allow-same-origin.${sizeNoteEn}${emuNoteEn}`,
        fullDescriptionJa: `外部リポジトリ（bubbls/ugs-singlefile）から単一 HTML として取得し、親オリジン権限なしの隔離 srcDoc iframe（allow-same-origin 無効）で実行します。${sizeNoteJa}${emuNoteJa}`,
        controls: 'Keyboard / Mouse (see in-game instructions)',
        controlsJa: 'キーボード / マウス操作（ゲーム内案内に準拠）',
        tags,
        accentHex: '#facc15',
        isRecommended: false,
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
    if (entry.sizeBytes && entry.sizeBytes > UGS_MAX_HTML_BYTES) {
      return {
        kind: 'error',
        reason: `This UGS single-file HTML exceeds the ${(UGS_MAX_HTML_BYTES / 1024 / 1024).toFixed(0)} MB safety cap (${formatMegabytes(entry.sizeBytes)}).`,
        reasonJa: `この UGS 単一 HTML は安全上限（${(UGS_MAX_HTML_BYTES / 1024 / 1024).toFixed(0)} MB）を超過しています（${formatMegabytes(entry.sizeBytes)}）。`,
        openExternalUrl: sanitizeHttpsUrl(entry.embedUrl),
      };
    }

    const candidates = entry.embedUrl ? buildFailoverUrls(entry.embedUrl) : [];
    if (candidates.length === 0) {
      return {
        kind: 'error',
        reason: 'This UGS entry does not have a valid HTTPS file URL.',
        reasonJa: 'この UGS ゲームに有効な HTTPS ファイル URL がありません。',
      };
    }

    let lastStatus: number | undefined;

    for (const candidateUrl of candidates) {
      if (signal?.aborted) {
        return {
          kind: 'error',
          reason: 'Launch cancelled.',
          reasonJa: '起動がキャンセルされました。',
        };
      }

      try {
        const res = await fetch(candidateUrl, {
          method: 'GET',
          mode: 'cors',
          credentials: 'omit',
          signal: buildTimeoutSignal(signal, 25000),
        });

        if (!res.ok) {
          lastStatus = res.status;
          continue;
        }

        const lenHeader = res.headers.get('content-length');
        const declaredBytes = lenHeader ? Number(lenHeader) : 0;
        if (Number.isFinite(declaredBytes) && declaredBytes > UGS_MAX_HTML_BYTES) {
          return {
            kind: 'error',
            reason: `UGS file exceeds the ${(UGS_MAX_HTML_BYTES / 1024 / 1024).toFixed(0)} MB in-browser safety limit (${formatMegabytes(declaredBytes)}).`,
            reasonJa: `UGS ファイルが安全上限（${(UGS_MAX_HTML_BYTES / 1024 / 1024).toFixed(0)} MB）を超過しています（${formatMegabytes(declaredBytes)}）。`,
            openExternalUrl: candidateUrl,
          };
        }

        const html = await res.text();
        if (!html.trim()) continue;
        if (html.length > UGS_MAX_HTML_BYTES) {
          return {
            kind: 'error',
            reason: `Downloaded UGS HTML exceeded the ${(UGS_MAX_HTML_BYTES / 1024 / 1024).toFixed(0)} MB safety limit.`,
            reasonJa: `取得した UGS HTML が安全上限（${(UGS_MAX_HTML_BYTES / 1024 / 1024).toFixed(0)} MB）を超過しました。`,
            openExternalUrl: candidateUrl,
          };
        }

        return {
          kind: 'srcdoc',
          html,
          sourceUrl: candidateUrl,
        };
      } catch {
        if (signal?.aborted) {
          return {
            kind: 'error',
            reason: 'Launch cancelled.',
            reasonJa: '起動がキャンセルされました。',
          };
        }
        // Try next failover mirror (jsDelivr -> raw.githubusercontent.com)
      }
    }

    return {
      kind: 'error',
      statusCode: lastStatus,
      reason: `Could not download UGS single-file HTML for "${entry.title}"${lastStatus ? ` (HTTP ${lastStatus})` : ''}.`,
      reasonJa: `「${entry.title}」の UGS 単一 HTML を取得できませんでした${lastStatus ? `（HTTP ${lastStatus}）` : ''}。`,
      openExternalUrl: candidates[0],
    };
  },
};
