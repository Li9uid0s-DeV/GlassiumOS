// -------------------------------------------------------------------------
// GlassiumOS Monochrome-Derived Lyrics Sync & Hybrid Enrichment Engine
// Inspired by monochrome-music/monochrome (Apache-2.0):
//  - High-precision binary-search line tracking with per-track ms offset
//  - Same-timestamp bilingual LRC merge (embedded translation detection)
//  - V1:/V2: duet vocalist agent parsing
//  - Hybrid Translation & Pronunciation Guide (embedded -> localStorage
//    cache -> server-side Gemini Helium /api/lyrics/enrich)
// -------------------------------------------------------------------------

import type { LyricLine } from '../proxyService';
import { backendFetch } from '../backendConfig';

export type LyricsEnrichTargetLang = 'ja' | 'en';

export interface MonochromeSyncedLine {
  index: number;
  time: number;
  endTime: number;
  text: string;
  agent?: 'v1' | 'v2';
  embeddedTranslation?: string;
  embeddedPronunciation?: string;
  isUnsynced?: boolean;
}

export interface LyricEnrichmentItem {
  translation: string;
  pronunciation: string;
}

export interface LyricsEnrichmentResult {
  items: LyricEnrichmentItem[];
  provider: 'embedded' | 'cache' | 'gemini-helium' | 'hybrid';
  targetLang: LyricsEnrichTargetLang;
}

const ENRICH_CACHE_STORAGE_KEY = 'glassium_lyrics_enrich_cache_v1';
const ENRICH_PREFS_STORAGE_KEY = 'glassium_lyrics_enrich_prefs_v1';
const ENRICH_CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
const ENRICH_MAX_CACHED_TRACKS = 40;

const VOCAL_LEAD_SECONDS = 0.06; // subtle perceptual sync lead

export interface LyricsDisplayPrefs {
  showTranslation: boolean;
  showPronunciation: boolean;
  targetLang: LyricsEnrichTargetLang;
}

export function loadLyricsDisplayPrefs(defaultLang: LyricsEnrichTargetLang): LyricsDisplayPrefs {
  if (typeof window === 'undefined') {
    return { showTranslation: false, showPronunciation: false, targetLang: defaultLang };
  }
  try {
    const raw = localStorage.getItem(ENRICH_PREFS_STORAGE_KEY);
    if (!raw) {
      return { showTranslation: false, showPronunciation: false, targetLang: defaultLang };
    }
    const parsed = JSON.parse(raw) as Partial<LyricsDisplayPrefs>;
    return {
      showTranslation: Boolean(parsed.showTranslation),
      showPronunciation: Boolean(parsed.showPronunciation),
      targetLang: parsed.targetLang === 'en' || parsed.targetLang === 'ja' ? parsed.targetLang : defaultLang,
    };
  } catch {
    return { showTranslation: false, showPronunciation: false, targetLang: defaultLang };
  }
}

export function saveLyricsDisplayPrefs(prefs: LyricsDisplayPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ENRICH_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

function hasCjkOrKana(text: string): boolean {
  return /[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF\u3400-\u4DBF\uAC00-\uD7AF]/.test(text);
}

function hasLatinLetters(text: string): boolean {
  return /[A-Za-z]{2,}/.test(text);
}

function stripVocalistPrefix(raw: string): { text: string; agent?: 'v1' | 'v2' } {
  const m = raw.match(/^\s*v([12])\s*:\s*(.*)$/i);
  if (m) {
    return {
      text: (m[2] || '').trim(),
      agent: m[1] === '2' ? 'v2' : 'v1',
    };
  }
  return { text: raw.trim() };
}

/**
 * Normalizes raw `LyricLine[]` into Monochrome-compatible synced lines:
 * - Parses `V1:` / `V2:` duet vocalist prefixes
 * - Merges consecutive lines sharing the exact same timestamp (<= 50ms) when
 *   the second line is an embedded translation or romanization
 * - Computes clean monotonic `endTime` intervals for smooth per-line rAF sweep
 */
export function normalizeMonochromeLyrics(
  rawLines: LyricLine[] | null | undefined,
  trackDuration = 180
): MonochromeSyncedLine[] {
  if (!Array.isArray(rawLines) || rawLines.length === 0) return [];

  const allUnsynced = rawLines.every((l) => Boolean(l.isUnsynced));
  if (allUnsynced) {
    return rawLines
      .map((l, idx) => {
        const { text, agent } = stripVocalistPrefix(l.text || '');
        return {
          index: idx,
          time: idx,
          endTime: idx + 1,
          text,
          agent,
          isUnsynced: true,
        };
      })
      .filter((l) => l.text.length > 0);
  }

  const merged: Array<{
    time: number;
    endTime?: number;
    text: string;
    agent?: 'v1' | 'v2';
    embeddedTranslation?: string;
    embeddedPronunciation?: string;
  }> = [];

  for (let i = 0; i < rawLines.length; i++) {
    const cur = rawLines[i];
    if (!cur || !cur.text || !cur.text.trim()) continue;
    const { text, agent } = stripVocalistPrefix(cur.text);
    if (!text) continue;

    const prev = merged[merged.length - 1];
    const isSameTimestamp =
      prev && Math.abs(cur.time - prev.time) <= 0.05 && !prev.embeddedTranslation;

    if (isSameTimestamp && prev) {
      // Detect bilingual / romanized paired line at identical timestamp (common in LRCLIB/Netease)
      const prevAsian = hasCjkOrKana(prev.text);
      const curAsian = hasCjkOrKana(text);
      const curLatin = hasLatinLetters(text);
      const isParenthesized = /^[([（【].*[)\]）】]$/.test(text);

      if (prevAsian && !curAsian && curLatin) {
        const cleanPaired = text.replace(/^[([（【]|[)\]）】]$/g, '').trim();
        const looksEnglish =
          /\b(the|and|into|with|that|this|from|your|you|we|are|is|was|were|have|has|will|can|not|don't|can't|won't|i'm|it's|of|to|for|in|on|at|my|our|their|night|love|heart|world|sky|dream|time)\b/i.test(
            cleanPaired
          );
        if (!looksEnglish && !prev.embeddedPronunciation) {
          prev.embeddedPronunciation = cleanPaired;
          continue;
        }
        prev.embeddedTranslation = cleanPaired;
        continue;
      }
      if (prevAsian !== curAsian || isParenthesized) {
        prev.embeddedTranslation = text.replace(/^[([（【]|[)\]）】]$/g, '').trim();
        continue;
      }
    }

    merged.push({
      time: Math.max(0, Number.isFinite(cur.time) ? cur.time : 0),
      endTime: typeof cur.endTime === 'number' && cur.endTime > cur.time ? cur.endTime : undefined,
      text,
      agent,
    });
  }

  // Ensure monotonic timestamps and accurate endTime spans
  merged.sort((a, b) => a.time - b.time);

  const safeDur = Number.isFinite(trackDuration) && trackDuration > 10 ? trackDuration : 180;

  return merged.map((item, idx) => {
    const nextLine = merged[idx + 1];
    let endTime: number;
    if (nextLine) {
      // Span smoothly up to next line start (capped at 10s for long instrumental gaps)
      const gap = nextLine.time - item.time;
      if (item.endTime && item.endTime > item.time + 0.25 && item.endTime <= nextLine.time) {
        endTime = item.endTime;
      } else {
        endTime = item.time + Math.max(0.35, Math.min(gap, 10));
      }
    } else {
      const remaining = Math.max(2.5, Math.min(8, safeDur - item.time));
      endTime = item.endTime && item.endTime > item.time + 0.35 ? item.endTime : item.time + remaining;
    }

    return {
      index: idx,
      time: item.time,
      endTime: Math.max(item.time + 0.25, endTime),
      text: item.text,
      agent: item.agent,
      embeddedTranslation: item.embeddedTranslation,
      embeddedPronunciation: item.embeddedPronunciation,
      isUnsynced: false,
    };
  });
}

/**
 * O(log N) binary search for active line index with perceptual vocal lead.
 */
export function findActiveLyricLineIndex(
  lines: MonochromeSyncedLine[],
  adjustedTimeSec: number
): number {
  if (!lines || lines.length === 0 || lines[0]?.isUnsynced) return -1;
  const target = adjustedTimeSec + VOCAL_LEAD_SECONDS;
  if (target < lines[0].time) return -1;

  let lo = 0;
  let hi = lines.length - 1;
  let best = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid].time <= target) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

/**
 * Computes normalized 0..1 progress for a single active line at `adjustedTimeSec`.
 */
export function computeLineProgress(
  line: MonochromeSyncedLine | undefined,
  adjustedTimeSec: number
): number {
  if (!line || line.isUnsynced) return 0;
  const duration = Math.max(0.25, line.endTime - line.time);
  const raw = (adjustedTimeSec + VOCAL_LEAD_SECONDS - line.time) / duration;
  if (raw <= 0) return 0;
  if (raw >= 1) return 1;
  return raw;
}

function hashLinesFingerprint(lines: MonochromeSyncedLine[]): string {
  let h = 2166136261;
  const sample = lines.map((l) => l.text).join('\n');
  for (let i = 0; i < sample.length; i++) {
    h ^= sample.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${lines.length}_${(h >>> 0).toString(36)}`;
}

interface StoredEnrichmentEntry {
  ts: number;
  items: LyricEnrichmentItem[];
}

function readEnrichmentCache(cacheKey: string): LyricEnrichmentItem[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(ENRICH_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const store = JSON.parse(raw) as Record<string, StoredEnrichmentEntry>;
    const hit = store[cacheKey];
    if (!hit || !Array.isArray(hit.items)) return null;
    if (Date.now() - hit.ts > ENRICH_CACHE_TTL_MS) return null;
    return hit.items;
  } catch {
    return null;
  }
}

function writeEnrichmentCache(cacheKey: string, items: LyricEnrichmentItem[]): void {
  if (typeof window === 'undefined' || items.length === 0) return;
  try {
    const raw = localStorage.getItem(ENRICH_CACHE_STORAGE_KEY);
    const store: Record<string, StoredEnrichmentEntry> = raw
      ? (JSON.parse(raw) as Record<string, StoredEnrichmentEntry>)
      : {};
    store[cacheKey] = { ts: Date.now(), items };
    const entries = Object.entries(store);
    if (entries.length > ENRICH_MAX_CACHED_TRACKS) {
      entries.sort((a, b) => a[1].ts - b[1].ts);
      const trimCount = entries.length - ENRICH_MAX_CACHED_TRACKS;
      for (let i = 0; i < trimCount; i++) {
        delete store[entries[i][0]];
      }
    }
    localStorage.setItem(ENRICH_CACHE_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore quota errors
  }
}

/**
 * Hybrid lyrics translation & pronunciation guide pipeline:
 * 1. Reuses embedded translations / pronunciations from lyrics source first
 * 2. Reuses persistent localStorage cache if already enriched for this track+lang
 * 3. Supplements missing entries via server-side `/api/lyrics/enrich` (Gemini Helium)
 */
export async function enrichLyricsHybrid(options: {
  trackId: string;
  trackTitle: string;
  artist: string;
  lines: MonochromeSyncedLine[];
  targetLang: LyricsEnrichTargetLang;
  needTranslation: boolean;
  needPronunciation: boolean;
  signal?: AbortSignal;
}): Promise<LyricsEnrichmentResult> {
  const {
    trackId,
    trackTitle,
    artist,
    lines,
    targetLang,
    needTranslation,
    needPronunciation,
    signal,
  } = options;

  const baseItems: LyricEnrichmentItem[] = lines.map((l) => ({
    translation: l.embeddedTranslation || '',
    pronunciation: l.embeddedPronunciation || '',
  }));

  if (lines.length === 0 || (!needTranslation && !needPronunciation)) {
    return { items: baseItems, provider: 'embedded', targetLang };
  }

  const hasAllEmbeddedTr =
    !needTranslation || lines.every((l) => !l.text.trim() || Boolean(l.embeddedTranslation));
  const hasAllEmbeddedPr =
    !needPronunciation || lines.every((l) => !l.text.trim() || Boolean(l.embeddedPronunciation));

  if (hasAllEmbeddedTr && hasAllEmbeddedPr) {
    return { items: baseItems, provider: 'embedded', targetLang };
  }

  const cacheKey = `${trackId || trackTitle}::${targetLang}::${hashLinesFingerprint(lines)}`;
  const cached = readEnrichmentCache(cacheKey);
  if (cached && cached.length === lines.length) {
    const mergedFromCache = baseItems.map((b, i) => ({
      translation: b.translation || cached[i]?.translation || '',
      pronunciation: b.pronunciation || cached[i]?.pronunciation || '',
    }));
    const cacheCoversTr =
      !needTranslation || mergedFromCache.some((x) => Boolean(x.translation));
    const cacheCoversPr =
      !needPronunciation || mergedFromCache.some((x) => Boolean(x.pronunciation));
    if (cacheCoversTr && cacheCoversPr) {
      return { items: mergedFromCache, provider: 'cache', targetLang };
    }
  }

  // Call server-side Gemini Helium enrichment endpoint for missing lines
  const res = await backendFetch('/api/lyrics/enrich', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      trackTitle,
      artist,
      targetLang,
      lines: lines.map((l) => l.text),
    }),
    signal,
  });

  if (!res.ok) {
    let errMsg = `HTTP ${res.status}`;
    try {
      const errJson = (await res.json()) as { error?: string };
      if (errJson?.error) errMsg = errJson.error;
    } catch {
      // ignore json parse error
    }
    throw new Error(errMsg);
  }

  const data = (await res.json()) as {
    items?: Array<{ translation?: string; pronunciation?: string }>;
  };
  const apiItems = Array.isArray(data.items) ? data.items : [];

  const merged: LyricEnrichmentItem[] = baseItems.map((b, i) => ({
    translation: b.translation || (apiItems[i]?.translation || '').trim(),
    pronunciation: b.pronunciation || (apiItems[i]?.pronunciation || '').trim(),
  }));

  writeEnrichmentCache(cacheKey, merged);

  const usedEmbedded = baseItems.some((b) => Boolean(b.translation || b.pronunciation));
  return {
    items: merged,
    provider: usedEmbedded ? 'hybrid' : 'gemini-helium',
    targetLang,
  };
}
