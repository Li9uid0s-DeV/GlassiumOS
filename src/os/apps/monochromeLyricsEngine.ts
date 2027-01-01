// -------------------------------------------------------------------------
// GlassiumOS Monochrome-Derived Lyrics Sync & Hybrid Enrichment Engine
// Inspired by monochrome-music/monochrome (Apache-2.0):
//  - High-precision binary-search line tracking with per-track ms offset
//  - Same-timestamp bilingual LRC merge (embedded translation detection)
//  - V1:/V2: duet vocalist agent parsing
//  - Hybrid Translation & Pronunciation Guide (embedded -> localStorage
//    cache -> server-side Gemini Helium /api/lyrics/enrich)
// -------------------------------------------------------------------------

import {
  buildMoraWeightedWordsForLine,
  type LyricLine,
  type LyricWord,
} from '../proxyService';
import { backendFetch } from '../backendConfig';

export type LyricsEnrichTargetLang = 'ja' | 'en';

export interface MonochromeSyncedLine {
  index: number;
  time: number;
  endTime: number;
  hasExplicitEndTime?: boolean;
  hasTimedWords?: boolean;
  isWordSynced?: boolean;
  isBackground?: boolean;
  text: string;
  words?: LyricWord[];
  agent?: 'v1' | 'v2';
  embeddedTranslation?: string;
  embeddedPronunciation?: string;
  isInterlude?: boolean;
  isUnsynced?: boolean;
  isCatalogFallback?: boolean;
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

export const VOCAL_LEAD_SECONDS = 0.06; // subtle perceptual sync lead

const TRACK_OFFSET_STORAGE_KEY_V2 = 'glassium_lyric_offsets_v2';
const LEGACY_TRACK_OFFSET_STORAGE_KEY_V1 = 'glassium_lyric_offsets_v1';
const GLOBAL_OFFSET_STORAGE_KEY_V1 = 'glassium_lyric_global_offset_v1';
export const LYRIC_OFFSET_CHANGED_EVENT = 'glassium-lyric-offset-changed';

function normalizeOffsetKeyPart(raw: string): string {
  return (raw || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\-_()（）【】「」『』〜~・.,!?'":：/\\]/g, '');
}

export function roundLyricOffsetStep(sec: number, min = -10, max = 10): number {
  if (!Number.isFinite(sec)) return 0;
  const clamped = Math.max(min, Math.min(max, sec));
  const rounded = Math.round(clamped * 20) / 20; // 0.05s precision
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function buildLyricOffsetKey(
  track: { id?: string; title?: string; artist?: string; duration?: number } | null | undefined,
  resolvedDurationSec?: number
): string {
  if (!track) return '';
  const titlePart = normalizeOffsetKeyPart(track.title || '');
  const primaryArtist = (track.artist || '').split(/[,、/&×]/)[0] || track.artist || '';
  const artistPart = normalizeOffsetKeyPart(primaryArtist);
  const rawDur =
    resolvedDurationSec && resolvedDurationSec > 30
      ? resolvedDurationSec
      : track.duration && track.duration > 30
      ? track.duration
      : 0;
  const durBucket = rawDur > 30 ? Math.round(rawDur / 3) * 3 : 0;
  if (!titlePart && !artistPart) return track.id || '';
  return `${titlePart}::${artistPart}::${durBucket}`;
}

export function loadTrackLyricOffset(
  track: { id?: string; title?: string; artist?: string; duration?: number } | null | undefined,
  resolvedDurationSec?: number
): number {
  if (!track || typeof window === 'undefined') return 0;
  const key = buildLyricOffsetKey(track, resolvedDurationSec);
  try {
    const rawV2 = localStorage.getItem(TRACK_OFFSET_STORAGE_KEY_V2);
    if (rawV2 && key) {
      const mapV2 = JSON.parse(rawV2) as Record<string, number>;
      if (key in mapV2) {
        return roundLyricOffsetStep(Number(mapV2[key]));
      }
    }
    // Graceful fallback to legacy v1 trackId offset
    if (track.id) {
      const rawV1 = localStorage.getItem(LEGACY_TRACK_OFFSET_STORAGE_KEY_V1);
      if (rawV1) {
        const mapV1 = JSON.parse(rawV1) as Record<string, number>;
        if (track.id in mapV1) {
          return roundLyricOffsetStep(Number(mapV1[track.id]));
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return 0;
}

export function saveTrackLyricOffset(
  track: { id?: string; title?: string; artist?: string; duration?: number } | null | undefined,
  offsetSec: number,
  resolvedDurationSec?: number
): number {
  const rounded = roundLyricOffsetStep(offsetSec, -10, 10);
  if (!track || typeof window === 'undefined') return rounded;
  const key = buildLyricOffsetKey(track, resolvedDurationSec);
  if (!key) return rounded;
  try {
    const raw = localStorage.getItem(TRACK_OFFSET_STORAGE_KEY_V2);
    const map: Record<string, number> = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    if (rounded === 0) {
      delete map[key];
    } else {
      map[key] = rounded;
    }
    const keys = Object.keys(map);
    if (keys.length > 200) {
      for (const k of keys.slice(0, keys.length - 200)) {
        delete map[k];
      }
    }
    localStorage.setItem(TRACK_OFFSET_STORAGE_KEY_V2, JSON.stringify(map));
    window.dispatchEvent(new CustomEvent(LYRIC_OFFSET_CHANGED_EVENT));
  } catch {
    // ignore storage errors
  }
  return rounded;
}

export function loadGlobalLyricOffset(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = localStorage.getItem(GLOBAL_OFFSET_STORAGE_KEY_V1);
    if (!raw) return 0;
    return roundLyricOffsetStep(Number(raw), -2.5, 2.5);
  } catch {
    return 0;
  }
}

export function saveGlobalLyricOffset(offsetSec: number): number {
  const rounded = roundLyricOffsetStep(offsetSec, -2.5, 2.5);
  if (typeof window === 'undefined') return rounded;
  try {
    if (rounded === 0) {
      localStorage.removeItem(GLOBAL_OFFSET_STORAGE_KEY_V1);
    } else {
      localStorage.setItem(GLOBAL_OFFSET_STORAGE_KEY_V1, String(rounded));
    }
    window.dispatchEvent(new CustomEvent(LYRIC_OFFSET_CHANGED_EVENT));
  } catch {
    // ignore storage errors
  }
  return rounded;
}

export function getEffectiveLyricOffset(
  track: { id?: string; title?: string; artist?: string; duration?: number } | null | undefined,
  resolvedDurationSec?: number
): number {
  return roundLyricOffsetStep(
    loadTrackLyricOffset(track, resolvedDurationSec) + loadGlobalLyricOffset(),
    -12,
    12
  );
}

// -------------------------------------------------------------------------
// Step 4-3: 2-Point Tap Linear Calibration (t' = a * t + b)
// Corrects constant offset AND playback speed / version drift simultaneously
// -------------------------------------------------------------------------
const TRACK_LINEAR_CAL_STORAGE_KEY_V1 = 'glassium_lyric_linear_cal_v1';
const TRACK_TAP_SYNCED_LRC_STORAGE_KEY_V1 = 'glassium_lyric_tap_synced_v1';

export interface TrackLinearCalibrationPoint {
  lyricTime: number;
  audioTime: number;
}

export interface TrackLinearCalibration {
  a: number;
  b: number;
  p1: TrackLinearCalibrationPoint;
  p2: TrackLinearCalibrationPoint;
  updatedAt: number;
}

export function computeTwoPointLinearCalibration(
  ptA: TrackLinearCalibrationPoint,
  ptB: TrackLinearCalibrationPoint
): TrackLinearCalibration | null {
  const [first, second] = ptA.audioTime <= ptB.audioTime ? [ptA, ptB] : [ptB, ptA];
  const dtAudio = second.audioTime - first.audioTime;
  const dtLyric = second.lyricTime - first.lyricTime;
  if (!Number.isFinite(dtAudio) || !Number.isFinite(dtLyric) || dtAudio < 3 || dtLyric < 2) {
    return null;
  }
  const rawA = dtLyric / dtAudio;
  const a = Math.round(Math.max(0.85, Math.min(1.15, rawA)) * 10000) / 10000;
  const rawB = first.lyricTime - a * first.audioTime;
  const b = Math.round(Math.max(-30, Math.min(30, rawB)) * 1000) / 1000;
  return {
    a,
    b,
    p1: first,
    p2: second,
    updatedAt: Date.now(),
  };
}

export function loadTrackLinearCalibration(
  track: { id?: string; title?: string; artist?: string; duration?: number } | null | undefined,
  resolvedDurationSec?: number
): TrackLinearCalibration | null {
  if (!track || typeof window === 'undefined') return null;
  const key = buildLyricOffsetKey(track, resolvedDurationSec);
  if (!key) return null;
  try {
    const raw = localStorage.getItem(TRACK_LINEAR_CAL_STORAGE_KEY_V1);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, TrackLinearCalibration>;
    const hit = map[key];
    if (
      hit &&
      Number.isFinite(hit.a) &&
      Number.isFinite(hit.b) &&
      hit.a >= 0.85 &&
      hit.a <= 1.15 &&
      Math.abs(hit.b) <= 30
    ) {
      return hit;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveTrackLinearCalibration(
  track: { id?: string; title?: string; artist?: string; duration?: number } | null | undefined,
  cal: TrackLinearCalibration,
  resolvedDurationSec?: number
): TrackLinearCalibration {
  if (!track || typeof window === 'undefined') return cal;
  const key = buildLyricOffsetKey(track, resolvedDurationSec);
  if (!key) return cal;
  try {
    const raw = localStorage.getItem(TRACK_LINEAR_CAL_STORAGE_KEY_V1);
    const map: Record<string, TrackLinearCalibration> = raw
      ? (JSON.parse(raw) as Record<string, TrackLinearCalibration>)
      : {};
    map[key] = { ...cal, updatedAt: Date.now() };
    const keys = Object.keys(map);
    if (keys.length > 120) {
      keys
        .sort((x, y) => (map[x]?.updatedAt || 0) - (map[y]?.updatedAt || 0))
        .slice(0, keys.length - 120)
        .forEach((k) => delete map[k]);
    }
    localStorage.setItem(TRACK_LINEAR_CAL_STORAGE_KEY_V1, JSON.stringify(map));
    window.dispatchEvent(new CustomEvent(LYRIC_OFFSET_CHANGED_EVENT));
  } catch {
    // ignore storage errors
  }
  return cal;
}

export function clearTrackLinearCalibration(
  track: { id?: string; title?: string; artist?: string; duration?: number } | null | undefined,
  resolvedDurationSec?: number
): void {
  if (!track || typeof window === 'undefined') return;
  const key = buildLyricOffsetKey(track, resolvedDurationSec);
  if (!key) return;
  try {
    const raw = localStorage.getItem(TRACK_LINEAR_CAL_STORAGE_KEY_V1);
    if (!raw) return;
    const map = JSON.parse(raw) as Record<string, TrackLinearCalibration>;
    if (key in map) {
      delete map[key];
      localStorage.setItem(TRACK_LINEAR_CAL_STORAGE_KEY_V1, JSON.stringify(map));
      window.dispatchEvent(new CustomEvent(LYRIC_OFFSET_CHANGED_EVENT));
    }
  } catch {
    // ignore storage errors
  }
}

export function applyEffectiveLyricClock(
  rawAudioTime: number,
  track: { id?: string; title?: string; artist?: string; duration?: number } | null | undefined,
  resolvedDurationSec?: number,
  linearCalOverride?: TrackLinearCalibration | null,
  offsetOverride?: number
): number {
  const safeRaw = Number.isFinite(rawAudioTime) ? Math.max(0, rawAudioTime) : 0;
  const cal =
    linearCalOverride !== undefined
      ? linearCalOverride
      : track
      ? loadTrackLinearCalibration(track, resolvedDurationSec)
      : null;
  const offset =
    offsetOverride !== undefined
      ? offsetOverride
      : track
      ? getEffectiveLyricOffset(track, resolvedDurationSec)
      : 0;
  const warped = cal ? cal.a * safeRaw + cal.b : safeRaw;
  return Math.max(0, warped + offset);
}

// -------------------------------------------------------------------------
// Step 4-3: Local Tap-Synced LRC Store (plain -> user-tapped synced LRC)
// -------------------------------------------------------------------------
interface StoredTapSyncedEntry {
  lines: LyricLine[];
  savedAt: number;
}

export function loadLocalCustomSyncedLyrics(
  track: { id?: string; title?: string; artist?: string; duration?: number } | null | undefined,
  resolvedDurationSec?: number
): LyricLine[] | null {
  if (!track || typeof window === 'undefined') return null;
  const key = buildLyricOffsetKey(track, resolvedDurationSec);
  if (!key) return null;
  try {
    const raw = localStorage.getItem(TRACK_TAP_SYNCED_LRC_STORAGE_KEY_V1);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, StoredTapSyncedEntry>;
    const hit = map[key];
    if (hit && Array.isArray(hit.lines) && hit.lines.length >= 2) {
      return hit.lines;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveLocalCustomSyncedLyrics(
  track: { id?: string; title?: string; artist?: string; duration?: number } | null | undefined,
  lines: LyricLine[],
  resolvedDurationSec?: number
): void {
  if (!track || typeof window === 'undefined' || lines.length < 2) return;
  const key = buildLyricOffsetKey(track, resolvedDurationSec);
  if (!key) return;
  try {
    const raw = localStorage.getItem(TRACK_TAP_SYNCED_LRC_STORAGE_KEY_V1);
    const map: Record<string, StoredTapSyncedEntry> = raw
      ? (JSON.parse(raw) as Record<string, StoredTapSyncedEntry>)
      : {};
    const sanitized: LyricLine[] = lines
      .filter((l) => l && typeof l.text === 'string' && l.text.trim().length > 0)
      .sort((a, b) => a.time - b.time)
      .map((l) => ({
        time: Math.max(0, Math.round(l.time * 100) / 100),
        text: l.text.trim(),
        isUnsynced: false,
      }));
    map[key] = { lines: sanitized, savedAt: Date.now() };
    const keys = Object.keys(map);
    if (keys.length > 30) {
      keys
        .sort((x, y) => (map[x]?.savedAt || 0) - (map[y]?.savedAt || 0))
        .slice(0, keys.length - 30)
        .forEach((k) => delete map[k]);
    }
    localStorage.setItem(TRACK_TAP_SYNCED_LRC_STORAGE_KEY_V1, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function clearLocalCustomSyncedLyrics(
  track: { id?: string; title?: string; artist?: string; duration?: number } | null | undefined,
  resolvedDurationSec?: number
): void {
  if (!track || typeof window === 'undefined') return;
  const key = buildLyricOffsetKey(track, resolvedDurationSec);
  if (!key) return;
  try {
    const raw = localStorage.getItem(TRACK_TAP_SYNCED_LRC_STORAGE_KEY_V1);
    if (!raw) return;
    const map = JSON.parse(raw) as Record<string, StoredTapSyncedEntry>;
    if (key in map) {
      delete map[key];
      localStorage.setItem(TRACK_TAP_SYNCED_LRC_STORAGE_KEY_V1, JSON.stringify(map));
    }
  } catch {
    // ignore storage errors
  }
}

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
    hasExplicitEndTime?: boolean;
    hasTimedWords?: boolean;
    isWordSynced?: boolean;
    isBackground?: boolean;
    text: string;
    words?: LyricWord[];
    agent?: 'v1' | 'v2';
    embeddedTranslation?: string;
    embeddedPronunciation?: string;
    isInterlude?: boolean;
    isCatalogFallback?: boolean;
  }> = [];

  for (let i = 0; i < rawLines.length; i++) {
    const cur = rawLines[i];
    if (!cur || !cur.text || !cur.text.trim()) continue;
    const stripped = stripVocalistPrefix(cur.text);
    const text = stripped.text;
    const agent = cur.agent || stripped.agent;
    if (!text) continue;

    const prev = merged[merged.length - 1];
    const isSameTimestamp =
      prev &&
      !prev.isInterlude &&
      !cur.isInterlude &&
      !prev.isBackground &&
      !cur.isBackground &&
      Math.abs(cur.time - prev.time) <= 0.05 &&
      !prev.embeddedTranslation;

    if (isSameTimestamp && prev) {
      // Detect bilingual / romanized paired line at identical timestamp (common in LRCLIB/Netease).
      // Strictly preserve prev.words & prev.hasTimedWords of the primary vocal line!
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

    // Strip any V1:/V2: prefix from the first word token if vocalist prefix was stripped from cur.text
    let cleanedWords: LyricWord[] | undefined =
      Array.isArray(cur.words) && cur.words.length > 0
        ? cur.words.map((w) => ({
            text: w.text,
            start: w.start,
            end: w.end,
            ...(w.isBackground ? { isBackground: true } : {}),
          }))
        : undefined;
    if (stripped.agent && cleanedWords && cleanedWords.length > 0) {
      cleanedWords[0] = {
        ...cleanedWords[0],
        text: cleanedWords[0].text.replace(/^\s*v[12]\s*:\s*/i, ''),
      };
      cleanedWords = cleanedWords.filter((w) => w.text.length > 0);
      if (cleanedWords.length === 0) cleanedWords = undefined;
    }

    const isWordSynced = Boolean(cur.isWordSynced || cur.hasTimedWords) && Boolean(cleanedWords && cleanedWords.length >= 2);
    merged.push({
      time: Math.max(0, Number.isFinite(cur.time) ? cur.time : 0),
      endTime: typeof cur.endTime === 'number' && cur.endTime > cur.time ? cur.endTime : undefined,
      hasExplicitEndTime: Boolean(cur.hasExplicitEndTime),
      hasTimedWords: isWordSynced,
      isWordSynced,
      isBackground: Boolean(cur.isBackground) || undefined,
      text,
      words: cleanedWords,
      agent,
      isInterlude: Boolean(cur.isInterlude),
      isCatalogFallback: Boolean(cur.isCatalogFallback),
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
    const clampedEnd = Math.max(item.time + 0.25, endTime);

    let resolvedWords: LyricWord[] | undefined;
    if (item.isInterlude) {
      resolvedWords = [];
    } else if (item.hasTimedWords && item.words && item.words.length > 0) {
      // Strictly prioritize real Enhanced LRC / TTML word timings
      resolvedWords = item.words;
    } else if (item.embeddedPronunciation) {
      // Calibrate mora weights using embedded pronunciation guide when real word timings are absent
      resolvedWords = buildMoraWeightedWordsForLine(item.text, item.time, clampedEnd, {
        pronunciationGuide: item.embeddedPronunciation,
        hasExplicitEndTime: item.hasExplicitEndTime,
      });
    } else if (item.words && item.words.length > 0) {
      resolvedWords = item.words;
    } else {
      resolvedWords = buildMoraWeightedWordsForLine(item.text, item.time, clampedEnd, {
        hasExplicitEndTime: item.hasExplicitEndTime,
      });
    }

    return {
      index: idx,
      time: item.time,
      endTime: clampedEnd,
      hasExplicitEndTime: item.hasExplicitEndTime || undefined,
      hasTimedWords: item.hasTimedWords || undefined,
      isWordSynced: item.isWordSynced || undefined,
      isBackground: item.isBackground || undefined,
      text: item.text,
      words: resolvedWords,
      agent: item.agent,
      embeddedTranslation: item.embeddedTranslation,
      embeddedPronunciation: item.embeddedPronunciation,
      isInterlude: item.isInterlude || undefined,
      isUnsynced: false,
      isCatalogFallback: item.isCatalogFallback || undefined,
    };
  });
}

/**
 * Step 4-4 Predictive Scroll (Lookahead):
 * Computes which line index the scroll container should center toward.
 * Anticipates the upcoming line 0.25s–0.60s ahead depending on line gap duration
 * so smooth scrolling arrives right as the next vocal line begins.
 */
export function computePredictiveScrollIndex(
  lines: MonochromeSyncedLine[],
  activeIndex: number,
  adjustedTimeSec: number
): number {
  if (!lines || lines.length === 0 || activeIndex < 0) return activeIndex;
  const nextIdx = activeIndex + 1;
  if (nextIdx >= lines.length) return activeIndex;
  const cur = lines[activeIndex];
  const next = lines[nextIdx];
  const gapToNext = Math.max(0, next.time - cur.time);
  const lookaheadSec = Math.max(0.25, Math.min(0.6, gapToNext * 0.18));
  const timeUntilNext = next.time - adjustedTimeSec;
  if (timeUntilNext <= lookaheadSec && timeUntilNext >= 0) {
    return nextIdx;
  }
  return activeIndex;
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
