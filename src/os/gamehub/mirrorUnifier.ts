// -------------------------------------------------------------------------
// GlassiumOS GameHub Multi-Source Mirror Unification Engine (Step 12-4)
// Groups identical games across builtin + 6 external sources into a single
// unified card with ordered Mirror candidates while strictly preventing
// sequel/edition false merges (e.g. Granny vs Granny 2, Slope vs Slope 2,
// 2048 vs 2048 Multitask, Vex 3 vs Vex 4).
// -------------------------------------------------------------------------

import type { GameCatalogSourceId, NormalizedGameEntry } from './types';

/**
 * Default playback mirror priority (stability, latency, and lightweight HTML5 first):
 *   builtin -> tglsc-cdn -> gn-math -> 55gms -> 3kh0 -> lumin -> ugs
 * Within the same game, native/HTML5 engines always outrank Flash and Emulator.
 */
export const MIRROR_SOURCE_PRIORITY: Record<GameCatalogSourceId, number> = {
  builtin: 0,
  'tglsc-cdn': 1,
  'gn-math': 2,
  '55gms': 3,
  '3kh0': 4,
  lumin: 5,
  ugs: 6,
};

const ENGINE_PRIORITY: Record<NormalizedGameEntry['engineType'], number> = {
  HTML5: 0,
  Unity: 1,
  Flash: 2,
  Emulator: 3,
};

/**
 * Packaging/platform parenthetical tags safe to strip during title normalization.
 * Edition discriminators (Remake, Deluxe, HD, DX, Classic, Chapter 2, etc.) are
 * intentionally NOT listed here so distinct editions never collide.
 */
const PACKAGING_BRACKET_RE =
  /\s*[([](?:html5|unblocked|web|webgl|offline|online\s*port|port|flash|flash\s*port|browser|free|new|fixed|fix|working|v?\d+(?:\.\d+)+)[)\]]/gi;

/** Trailing explicit version markers like "v1.2", "ver. 3", "version 2.0.1" (NEVER bare sequel numbers) */
const TRAILING_VERSION_RE = /\s+(?:v|ver\.?|version|build)\s*\d+(?:\.\d+)*[a-z]?$/i;

/** Generic ambiguous keys that must NEVER be unified across different sources */
const AMBIGUOUS_NORMALIZED_KEYS = new Set([
  '1',
  '2',
  '3',
  'game',
  'games',
  'test',
  'demo',
  'play',
  'index',
  'app',
  'home',
  'main',
  'new',
  'classic',
  'retro',
  'arcade',
  'puzzle',
  'action',
  'racing',
  'shooter',
  'clicker',
  'idle',
  'simulator',
  'sandbox',
  'offline',
  'flash',
  'emulator',
  'rom',
  'html5',
  'unblocked',
]);

/** Edition / variant words preserved as explicit discriminators so variants never false-merge */
const EDITION_DISCRIMINATOR_TOKENS = new Set([
  'remake',
  'remastered',
  'deluxe',
  'dx',
  'hd',
  'classic',
  'lite',
  'pro',
  'plus',
  'gold',
  'special',
  'ultimate',
  'reloaded',
  'multitask',
  'multiplayer',
  'coop',
  'origins',
  'zero',
  'unlimited',
  'infinity',
  'infinite',
  'extended',
  'expanded',
  'redux',
  'turbo',
  'championship',
  'world',
  '2d',
  '3d',
  'vr',
  'advance',
  'pocket',
  'mini',
  'junior',
  'jr',
  'random',
  'legends',
  'arena',
  'chaos',
  'hardcore',
  'impossible',
  'christmas',
  'halloween',
  'winter',
  'summer',
  'easter',
  'spooky',
  'space',
  'neon',
  'dark',
  'nightmare',
  'chapter',
  'episode',
  'part',
  'act',
]);

const ROMAN_SEQUEL_MAP: Record<string, string> = {
  ii: '2',
  iii: '3',
  iv: '4',
  vi: '6',
  vii: '7',
  viii: '8',
  ix: '9',
  x: '10',
};

export interface NormalizedTitleSignature {
  /** Compact alphanumeric key (e.g. "subwaysurfers", "granny2", "vex5") */
  titleKey: string;
  /** Tokenized representation preserving word boundaries */
  tokens: string[];
  /** Explicit sequel numbers & edition discriminators to prevent false merges */
  discriminators: string[];
  /** Optional normalized slug secondary key */
  slugKey: string;
  /** True when safe to participate in cross-source unification */
  mergeable: boolean;
}

export function normalizeTitleSignature(
  title: string,
  slug?: string
): NormalizedTitleSignature {
  // 1. NFKC converts full-width Japanese ASCII variants (e.g. ２０４８, ＦＮＦ) to standard ASCII
  let cleaned = title.normalize('NFKC').trim();
  // Remove packaging-only brackets repeatedly (e.g. "(Offline)", "[Unblocked]")
  let prev = '';
  while (cleaned !== prev) {
    prev = cleaned;
    cleaned = cleaned.replace(PACKAGING_BRACKET_RE, '').trim();
  }
  cleaned = cleaned.replace(TRAILING_VERSION_RE, '').trim();

  // Normalize common equivalences before tokenizing
  const lower = cleaned
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/\s*&\s*/g, ' and ')
    .replace(/\bfive nights at freddys\b/g, 'fnaf')
    .replace(/\bfriday night funkin\b/g, 'fnf')
    .replace(/\bplants vs\.?\s*zombies\b/g, 'pvz')
    .replace(/\.io\b/g, ' io')
    .replace(/\.lol\b/g, ' lol');

  const rawTokens = lower
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  // Convert trailing Roman sequel numerals (e.g. "II" -> "2", "III" -> "3") when preceded by a title token
  const tokens = rawTokens.map((tok, idx) => {
    if (idx > 0 && ROMAN_SEQUEL_MAP[tok]) {
      return ROMAN_SEQUEL_MAP[tok];
    }
    return tok;
  });

  const titleKey = tokens.join('');

  // Extract explicit sequel/edition discriminators
  const discriminators: string[] = [];
  tokens.forEach((tok, idx) => {
    if (idx > 0 && /^\d+$/.test(tok)) {
      discriminators.push(`num:${tok}`);
    } else if (EDITION_DISCRIMINATOR_TOKENS.has(tok)) {
      discriminators.push(`ed:${tok}`);
    }
  });

  // Secondary slug key (normalized the same way, stripping packaging suffixes)
  const slugKey = slug
    ? slug
        .normalize('NFKC')
        .toLowerCase()
        .replace(/[-_](offline|html5|unblocked|web|flash|port)$/i, '')
        .replace(/[^a-z0-9]+/g, '')
    : '';

  const mergeable =
    titleKey.length >= 3 &&
    !AMBIGUOUS_NORMALIZED_KEYS.has(titleKey);

  return {
    titleKey,
    tokens,
    discriminators,
    slugKey,
    mergeable,
  };
}

function discriminatorsConflict(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return true;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return true;
  }
  return false;
}

function hasRealArtworkUrl(url?: string): boolean {
  if (!url) return false;
  const t = url.trim();
  if (!t) return false;
  if (/^data:image\/svg\+xml/i.test(t)) return false;
  return /^https:\/\//i.test(t) || /^data:image\/(png|jpeg|webp|gif)/i.test(t);
}

function compareMirrorEntries(a: NormalizedGameEntry, b: NormalizedGameEntry): number {
  // 1. Native/HTML5 before Flash/Emulator (except builtin native modes stay #1)
  const aBuiltinNative = a.sourceId === 'builtin' && (a.playMode === 'native' || a.playMode === 'local-html');
  const bBuiltinNative = b.sourceId === 'builtin' && (b.playMode === 'native' || b.playMode === 'local-html');
  if (aBuiltinNative !== bBuiltinNative) return aBuiltinNative ? -1 : 1;

  const engDiff = (ENGINE_PRIORITY[a.engineType] ?? 9) - (ENGINE_PRIORITY[b.engineType] ?? 9);
  if (engDiff !== 0) return engDiff;

  // 2. Source priority (stability & lightness)
  const srcDiff = (MIRROR_SOURCE_PRIORITY[a.sourceId] ?? 99) - (MIRROR_SOURCE_PRIORITY[b.sourceId] ?? 99);
  if (srcDiff !== 0) return srcDiff;

  // 3. Prefer entries with real artwork
  const imgDiff = (hasRealArtworkUrl(b.thumbnailUrl) ? 1 : 0) - (hasRealArtworkUrl(a.thumbnailUrl) ? 1 : 0);
  if (imgDiff !== 0) return imgDiff;

  // 4. Prefer lighter single-file HTMLs if sizeBytes is known
  const sizeA = a.sizeBytes ?? 0;
  const sizeB = b.sizeBytes ?? 0;
  if (sizeA > 0 && sizeB > 0 && sizeA !== sizeB) return sizeA - sizeB;

  return a.uid.localeCompare(b.uid);
}

export interface UnifiedGameGroup {
  /** Stable canonical key (`unified:<titleKey>` for merged groups, or single `entry.uid`) */
  groupKey: string;
  /** True when the group merged >= 2 entries across mirrors */
  isMerged: boolean;
  /** Highest-priority primary entry (drives default title/category/id) */
  primary: NormalizedGameEntry;
  /** All mirrors sorted by priority (builtin -> tglsc-cdn -> gn-math -> 55gms -> 3kh0 -> lumin -> ugs) */
  mirrors: NormalizedGameEntry[];
  /** Best representative thumbnail (prefers real https:// artwork from any mirror over SVG placeholders) */
  bestThumbnailUrl?: string;
  /** Distinct source IDs present in this group (ordered by priority) */
  sourceIds: GameCatalogSourceId[];
  /** Combined search/category tags across mirrors */
  combinedTags: string[];
}

export interface MirrorUnificationStats {
  rawEntryCount: number;
  unifiedCardCount: number;
  mergedGroupCount: number;
  maxMirrors: number;
  topMergedExamples: Array<{
    title: string;
    groupKey: string;
    mirrorCount: number;
    sources: GameCatalogSourceId[];
  }>;
}

export interface MirrorUnificationResult {
  groups: UnifiedGameGroup[];
  stats: MirrorUnificationStats;
}

export function unifyGameEntries(options: {
  entries: NormalizedGameEntry[];
  blockedGameUids?: Iterable<string>;
  blockedSourceKeys?: Iterable<string>;
  unmergedGroupKeys?: Iterable<string>;
}): MirrorUnificationResult {
  const blockedUids = new Set(options.blockedGameUids || []);
  const blockedMirrorKeys = new Set(options.blockedSourceKeys || []);
  const unmergedKeys = new Set(options.unmergedGroupKeys || []);

  // Filter individually blocked mirrors/entries first
  const eligible: NormalizedGameEntry[] = [];
  for (const entry of options.entries) {
    if (blockedUids.has(entry.uid)) continue;
    if (entry.legacyId && blockedUids.has(entry.legacyId)) continue;
    if (blockedMirrorKeys.has(`${entry.sourceId}:${entry.sourceGameId}`)) continue;
    eligible.push(entry);
  }

  // Bucket by normalized titleKey (primary) with safe slugKey cross-index (secondary)
  interface Bucket {
    canonicalKey: string;
    sig: NormalizedTitleSignature;
    entries: NormalizedGameEntry[];
  }

  const bucketsByTitleKey = new Map<string, Bucket>();
  const slugToTitleKey = new Map<string, string>();
  const standaloneEntries: NormalizedGameEntry[] = [];

  for (const entry of eligible) {
    const sig = normalizeTitleSignature(entry.title, entry.slug);
    const candidateGroupKey = `unified:${sig.titleKey}`;

    // Skip unification if ambiguous OR explicitly unmerged by user
    if (!sig.mergeable || unmergedKeys.has(candidateGroupKey) || unmergedKeys.has(entry.uid)) {
      standaloneEntries.push(entry);
      continue;
    }

    let bucket = bucketsByTitleKey.get(sig.titleKey);

    // Secondary slug matching ONLY when titleKey wasn't found yet, slugKey is strong (>=5 chars),
    // and neither sequel/edition discriminators nor title roots conflict.
    if (!bucket && sig.slugKey.length >= 5) {
      const mappedTitleKey = slugToTitleKey.get(sig.slugKey);
      if (mappedTitleKey) {
        const candidate = bucketsByTitleKey.get(mappedTitleKey);
        if (
          candidate &&
          !unmergedKeys.has(`unified:${candidate.canonicalKey}`) &&
          !discriminatorsConflict(candidate.sig.discriminators, sig.discriminators)
        ) {
          bucket = candidate;
        }
      }
    }

    if (bucket) {
      // Double-check discriminator consistency before merging
      if (discriminatorsConflict(bucket.sig.discriminators, sig.discriminators)) {
        standaloneEntries.push(entry);
      } else {
        bucket.entries.push(entry);
      }
    } else {
      const newBucket: Bucket = {
        canonicalKey: sig.titleKey,
        sig,
        entries: [entry],
      };
      bucketsByTitleKey.set(sig.titleKey, newBucket);
      if (sig.slugKey.length >= 5 && !slugToTitleKey.has(sig.slugKey)) {
        slugToTitleKey.set(sig.slugKey, sig.titleKey);
      }
    }
  }

  const groups: UnifiedGameGroup[] = [];

  const finalizeBucket = (entries: NormalizedGameEntry[], canonicalTitleKey?: string) => {
    const sorted = [...entries].sort(compareMirrorEntries);
    const isMerged = sorted.length > 1 && Boolean(canonicalTitleKey);
    const groupKey = isMerged ? `unified:${canonicalTitleKey}` : sorted[0].uid;

    // Honor game-level blocklist on unified groupKey as well
    if (blockedUids.has(groupKey)) return;

    const primary = sorted[0];

    // Representative thumbnail: prefer real HTTPS artwork from ANY mirror over SVG placeholder / empty
    let bestThumbnailUrl: string | undefined;
    for (const m of sorted) {
      if (hasRealArtworkUrl(m.thumbnailUrl)) {
        bestThumbnailUrl = m.thumbnailUrl;
        break;
      }
    }
    if (!bestThumbnailUrl) {
      bestThumbnailUrl = primary.thumbnailUrl;
    }

    const sourceIds: GameCatalogSourceId[] = [];
    const seenSources = new Set<GameCatalogSourceId>();
    const combinedTags: string[] = [];
    const seenTags = new Set<string>();

    for (const m of sorted) {
      if (!seenSources.has(m.sourceId)) {
        seenSources.add(m.sourceId);
        sourceIds.push(m.sourceId);
      }
      for (const t of m.tags || []) {
        const tl = t.toLowerCase();
        if (!seenTags.has(tl)) {
          seenTags.add(tl);
          combinedTags.push(t);
        }
      }
    }

    groups.push({
      groupKey,
      isMerged,
      primary,
      mirrors: sorted,
      bestThumbnailUrl,
      sourceIds,
      combinedTags: combinedTags.slice(0, 12),
    });
  };

  for (const bucket of bucketsByTitleKey.values()) {
    // If the user unmerged this group key, emit each mirror as its own standalone card
    if (bucket.entries.length > 1 && unmergedKeys.has(`unified:${bucket.canonicalKey}`)) {
      for (const entry of bucket.entries) {
        finalizeBucket([entry]);
      }
      continue;
    }
    finalizeBucket(bucket.entries, bucket.entries.length > 1 ? bucket.canonicalKey : undefined);
  }

  for (const entry of standaloneEntries) {
    finalizeBucket([entry]);
  }

  // Sort unified catalog deterministically: builtin first, then multi-mirror popular games, then source priority
  groups.sort((a, b) => {
    const aBuiltin = a.primary.sourceId === 'builtin' ? 0 : 1;
    const bBuiltin = b.primary.sourceId === 'builtin' ? 0 : 1;
    if (aBuiltin !== bBuiltin) return aBuiltin - bBuiltin;

    // Among external games, surface multi-mirror & popular titles earlier
    const aPop = a.primary.isRecommended ? 0 : 1;
    const bPop = b.primary.isRecommended ? 0 : 1;
    if (aPop !== bPop) return aPop - bPop;

    if (a.sourceIds.length !== b.sourceIds.length) {
      return b.sourceIds.length - a.sourceIds.length;
    }

    const pDiff =
      (MIRROR_SOURCE_PRIORITY[a.primary.sourceId] ?? 99) -
      (MIRROR_SOURCE_PRIORITY[b.primary.sourceId] ?? 99);
    if (pDiff !== 0) return pDiff;

    return a.primary.title.localeCompare(b.primary.title);
  });

  const mergedGroups = groups.filter((g) => g.isMerged);
  const maxMirrors = mergedGroups.reduce((max, g) => Math.max(max, g.mirrors.length), 1);
  const topMergedExamples = [...mergedGroups]
    .sort((a, b) => b.sourceIds.length - a.sourceIds.length || b.mirrors.length - a.mirrors.length)
    .slice(0, 10)
    .map((g) => ({
      title: g.primary.title,
      groupKey: g.groupKey,
      mirrorCount: g.mirrors.length,
      sources: g.sourceIds,
    }));

  return {
    groups,
    stats: {
      rawEntryCount: eligible.length,
      unifiedCardCount: groups.length,
      mergedGroupCount: mergedGroups.length,
      maxMirrors,
      topMergedExamples,
    },
  };
}
