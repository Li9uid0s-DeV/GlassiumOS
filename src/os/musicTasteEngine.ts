// -------------------------------------------------------------------------
// GlassiumOS Local Music Taste Profile & Recommendation Engine (Step 9)
// 100% client-local scoring — never transmits listening history to external AI.
// -------------------------------------------------------------------------

import {
  MonochromeTrack,
  MusicArtistCard,
  HierarchicalSearchResult,
  normalizeTrackCore,
  isUnofficialTrackCandidate,
} from './proxyService';
import { safeSetJson } from './storageGuard';
import { scheduleDomainSyncPush } from './cloudSyncDomains';

export const MUSIC_TASTE_EVENTS_KEY = 'glassium_music_taste_events_v1';
export const MUSIC_TASTE_CLEARED_KEY = 'glassium_music_taste_cleared_v1';

export function isTasteBaselineCleared(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MUSIC_TASTE_CLEARED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setTasteBaselineCleared(cleared: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (cleared) {
      window.localStorage.setItem(MUSIC_TASTE_CLEARED_KEY, '1');
    } else {
      window.localStorage.removeItem(MUSIC_TASTE_CLEARED_KEY);
    }
  } catch {
    // ignore
  }
}

export type TasteEventType =
  | 'play-complete'
  | 'play-partial'
  | 'play-repeat'
  | 'play-skip'
  | 'favorite-track'
  | 'favorite-artist'
  | 'playlist-add';

export interface MusicTasteEvent {
  id: string;
  type: TasteEventType;
  timestamp: number;
  trackId?: string;
  title?: string;
  artist: string;
  genre?: string;
  year?: number;
  completionRatio?: number;
}

// Explicit, transparent event weights used for local taste scoring
export const TASTE_EVENT_WEIGHTS: Record<TasteEventType, number> = {
  'play-complete': 3.0, // Played >= 80% or reached track end
  'play-partial': 1.2, // Played 35% - 79%
  'play-repeat': 2.5, // Repeated track (Repeat-1 or replayed soon)
  'play-skip': -1.5, // Skipped early (< 25% and < 30s)
  'favorite-track': 4.0, // Added track to Favorites
  'favorite-artist': 5.0, // Followed / favorited artist
  'playlist-add': 2.5, // Added track to a custom playlist
};

const HALF_LIFE_MS = 30 * 24 * 60 * 60 * 1000; // 30-day recency decay
const MAX_STORED_EVENTS = 300;

const GENERIC_GENRES = new Set([
  '',
  'music',
  'unknown',
  'audio',
  'other',
  'general',
  'song',
  'single',
  'album',
  '音楽',
]);

export interface ArtistAffinityEntry {
  key: string;
  name: string;
  score: number;
  playCount: number;
  completedCount: number;
  favoriteCount: number;
  playlistCount: number;
}

export interface GenreAffinityEntry {
  key: string;
  label: string;
  score: number;
  count: number;
}

export interface DecadeAffinityEntry {
  decade: number;
  label: string;
  score: number;
  count: number;
}

export interface MusicTasteProfile {
  artistScores: Record<string, ArtistAffinityEntry>;
  genreScores: Record<string, GenreAffinityEntry>;
  decadeScores: Record<string, DecadeAffinityEntry>;
  topArtists: ArtistAffinityEntry[];
  topGenres: GenreAffinityEntry[];
  topDecades: DecadeAffinityEntry[];
  heardTrackIds: Set<string>;
  totalSignals: number;
}

export interface ReasonedRecommendationItem {
  track: MonochromeTrack;
  score: number;
  reasonType: 'artist-frequent' | 'artist-favorite' | 'genre' | 'decade';
  reasonJa: string;
  reasonEn: string;
}

export interface PlaylistLike {
  tracks: MonochromeTrack[];
}

function cleanPrimaryArtist(artist: string): string {
  return String(artist || '')
    .replace(/\s*(?:作曲|作詞|編曲|feat\.|ft\.|with|prod\.).*$/i, '')
    .split(/[,、/]/)[0]
    .trim();
}

function normalizeArtistKey(artist: string): string {
  return normalizeTrackCore(cleanPrimaryArtist(artist));
}

function normalizeGenre(genre?: string): { key: string; label: string } | null {
  const raw = String(genre || '').trim();
  const key = raw.toLowerCase();
  if (!raw || GENERIC_GENRES.has(key)) return null;
  return { key, label: raw };
}

function normalizeDecade(year?: number): number | null {
  const y = Number(year);
  if (!Number.isFinite(y) || y < 1950 || y > 2035) return null;
  return Math.floor(y / 10) * 10;
}

function recencyDecay(timestamp: number, now: number): number {
  const ageMs = Math.max(0, now - timestamp);
  return Math.pow(0.5, ageMs / HALF_LIFE_MS);
}

export function loadTasteEvents(): MusicTasteEvent[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(MUSIC_TASTE_EVENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (ev): ev is MusicTasteEvent =>
        Boolean(ev) &&
        typeof ev.id === 'string' &&
        typeof ev.type === 'string' &&
        typeof ev.artist === 'string' &&
        typeof ev.timestamp === 'number'
    );
  } catch {
    return [];
  }
}

export function saveTasteEvents(events: MusicTasteEvent[]): void {
  if (typeof window === 'undefined') return;
  safeSetJson(MUSIC_TASTE_EVENTS_KEY, events.slice(0, MAX_STORED_EVENTS));
  scheduleDomainSyncPush('music_taste_events');
}

export function appendTasteEvent(
  prev: MusicTasteEvent[],
  input: Omit<MusicTasteEvent, 'id' | 'timestamp'> & { timestamp?: number }
): MusicTasteEvent[] {
  const primaryArtist = cleanPrimaryArtist(input.artist);
  if (!primaryArtist) return prev;
  const ev: MusicTasteEvent = {
    ...input,
    artist: primaryArtist,
    id: `te-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: input.timestamp ?? Date.now(),
  };
  const next = [ev, ...prev].slice(0, MAX_STORED_EVENTS);
  saveTasteEvents(next);
  return next;
}

export function clearStoredTasteEvents(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(MUSIC_TASTE_EVENTS_KEY);
  } catch {
    // ignore
  }
}

/**
 * Migrate legacy playHistory into baseline taste events on first load without
 * altering the existing `glassium_music_v6_history` format.
 */
export function loadOrMigrateTasteEvents(legacyHistory: MonochromeTrack[]): MusicTasteEvent[] {
  if (isTasteBaselineCleared()) {
    return loadTasteEvents();
  }
  const existing = loadTasteEvents();
  if (existing.length > 0 || legacyHistory.length === 0) {
    return existing;
  }
  const now = Date.now();
  const migrated: MusicTasteEvent[] = [];
  legacyHistory.slice(0, 30).forEach((tr, idx) => {
    const artist = cleanPrimaryArtist(tr.artist);
    if (!artist) return;
    migrated.push({
      id: `mig-${idx}-${tr.id}`,
      type: 'play-partial',
      timestamp: now - idx * 60 * 60 * 1000,
      trackId: tr.id,
      title: tr.title,
      artist,
      genre: tr.genre,
      year: tr.year,
    });
  });
  if (migrated.length > 0) {
    saveTasteEvents(migrated);
  }
  return migrated;
}

export function computeMusicTasteProfile(params: {
  events: MusicTasteEvent[];
  favoriteTracks: MonochromeTrack[];
  favoriteArtists: MusicArtistCard[];
  playlists: PlaylistLike[];
  playHistory: MonochromeTrack[];
  includeLibrarySnapshot?: boolean;
  now?: number;
}): MusicTasteProfile {
  const now = params.now ?? Date.now();
  const artistScores: Record<string, ArtistAffinityEntry> = {};
  const genreScores: Record<string, GenreAffinityEntry> = {};
  const decadeScores: Record<string, DecadeAffinityEntry> = {};
  const heardTrackIds = new Set<string>();
  let totalSignals = 0;

  const addArtistDelta = (
    rawArtist: string,
    delta: number,
    meta?: { isPlay?: boolean; isComplete?: boolean; isFav?: boolean; isPlaylist?: boolean }
  ) => {
    const display = cleanPrimaryArtist(rawArtist);
    const key = normalizeArtistKey(display);
    if (!key) return;
    if (!artistScores[key]) {
      artistScores[key] = {
        key,
        name: display,
        score: 0,
        playCount: 0,
        completedCount: 0,
        favoriteCount: 0,
        playlistCount: 0,
      };
    }
    artistScores[key].score += delta;
    if (meta?.isPlay) artistScores[key].playCount += 1;
    if (meta?.isComplete) artistScores[key].completedCount += 1;
    if (meta?.isFav) artistScores[key].favoriteCount += 1;
    if (meta?.isPlaylist) artistScores[key].playlistCount += 1;
  };

  const addGenreDelta = (rawGenre: string | undefined, delta: number) => {
    const g = normalizeGenre(rawGenre);
    if (!g) return;
    if (!genreScores[g.key]) {
      genreScores[g.key] = { key: g.key, label: g.label, score: 0, count: 0 };
    }
    genreScores[g.key].score += delta;
    if (delta > 0) genreScores[g.key].count += 1;
  };

  const addDecadeDelta = (year: number | undefined, delta: number) => {
    const dec = normalizeDecade(year);
    if (!dec) return;
    const key = String(dec);
    if (!decadeScores[key]) {
      decadeScores[key] = { decade: dec, label: `${dec}s`, score: 0, count: 0 };
    }
    decadeScores[key].score += delta;
    if (delta > 0) decadeScores[key].count += 1;
  };

  // 1. Playback & interaction events with 30-day recency decay
  for (const ev of params.events) {
    const baseWeight = TASTE_EVENT_WEIGHTS[ev.type] ?? 0;
    if (baseWeight === 0) continue;
    const weighted = baseWeight * recencyDecay(ev.timestamp, now);
    if (ev.trackId) heardTrackIds.add(ev.trackId);
    const isPlay = ev.type === 'play-complete' || ev.type === 'play-partial' || ev.type === 'play-repeat';
    addArtistDelta(ev.artist, weighted, {
      isPlay,
      isComplete: ev.type === 'play-complete' || ev.type === 'play-repeat',
      isFav: ev.type === 'favorite-track' || ev.type === 'favorite-artist',
      isPlaylist: ev.type === 'playlist-add',
    });
    addGenreDelta(ev.genre, weighted * 0.55);
    addDecadeDelta(ev.year, weighted * 0.25);
    if (weighted > 0) totalSignals += 1;
  }

  // 2. Live Favorites & Playlists snapshots (suppressed if user explicitly reset taste profile until new signals arrive)
  if (params.includeLibrarySnapshot !== false) {
    for (const tr of params.favoriteTracks) {
      heardTrackIds.add(tr.id);
      addArtistDelta(tr.artist, TASTE_EVENT_WEIGHTS['favorite-track'] * 0.85, { isFav: true });
      addGenreDelta(tr.genre, 1.8);
      addDecadeDelta(tr.year, 0.7);
      totalSignals += 1;
    }

    for (const art of params.favoriteArtists) {
      addArtistDelta(art.name, TASTE_EVENT_WEIGHTS['favorite-artist'], { isFav: true });
      addGenreDelta(art.genre, 1.5);
      totalSignals += 1;
    }

    for (const pl of params.playlists) {
      for (const tr of pl.tracks) {
        heardTrackIds.add(tr.id);
        addArtistDelta(tr.artist, TASTE_EVENT_WEIGHTS['playlist-add'] * 0.6, { isPlaylist: true });
        addGenreDelta(tr.genre, 1.0);
        addDecadeDelta(tr.year, 0.4);
        totalSignals += 1;
      }
    }
  }

  for (const tr of params.playHistory) {
    heardTrackIds.add(tr.id);
  }

  const topArtists = Object.values(artistScores)
    .filter((a) => a.score > 0.4)
    .sort((a, b) => b.score - a.score);

  const topGenres = Object.values(genreScores)
    .filter((g) => g.score > 0.4)
    .sort((a, b) => b.score - a.score);

  const topDecades = Object.values(decadeScores)
    .filter((d) => d.score > 0.4)
    .sort((a, b) => b.score - a.score);

  return {
    artistScores,
    genreScores,
    decadeScores,
    topArtists,
    topGenres,
    topDecades,
    heardTrackIds,
    totalSignals,
  };
}

/**
 * Compute query relevance score (0..100).
 * Tracks below MIN_RELEVANCE_FOR_TASTE_BOOST receive ZERO taste boost so unrelated tracks
 * can never jump ahead of query-matching results.
 */
const MIN_RELEVANCE_FOR_TASTE_BOOST = 35;

function computeQueryRelevance(query: string, title: string, artist: string, album = ''): number {
  const qNorm = normalizeTrackCore(query);
  if (!qNorm) return 0;
  const tNorm = normalizeTrackCore(title);
  const aNorm = normalizeTrackCore(artist);
  const alNorm = normalizeTrackCore(album);

  if (tNorm === qNorm || aNorm === qNorm) return 100;
  if (tNorm.startsWith(qNorm) || aNorm.startsWith(qNorm)) return 88;
  if (tNorm.includes(qNorm) || aNorm.includes(qNorm)) return 76;
  if (alNorm && alNorm.includes(qNorm)) return 56;

  // Token overlap for multi-word queries (e.g. "米津玄師 Lemon")
  const tokens = query
    .normalize('NFKC')
    .toLowerCase()
    .split(/[\s\u3000,、/]+/)
    .map((t) => normalizeTrackCore(t))
    .filter((t) => t.length >= 2);
  if (tokens.length === 0) return 0;

  const combined = `${tNorm} ${aNorm} ${alNorm}`;
  let matched = 0;
  for (const tok of tokens) {
    if (combined.includes(tok)) matched += 1;
  }
  const ratio = matched / tokens.length;
  if (ratio >= 1) return 82;
  if (ratio >= 0.5) return Math.round(40 + ratio * 30);
  return Math.round(ratio * 25);
}

function computeItemTasteAffinity(
  profile: MusicTasteProfile,
  artist: string,
  genre?: string,
  year?: number
): number {
  if (profile.totalSignals <= 0) return 0;
  const aKey = normalizeArtistKey(artist);
  const aEntry = aKey ? profile.artistScores[aKey] : undefined;
  const gNorm = normalizeGenre(genre);
  const gEntry = gNorm ? profile.genreScores[gNorm.key] : undefined;
  const dec = normalizeDecade(year);
  const dEntry = dec ? profile.decadeScores[String(dec)] : undefined;

  let raw = 0;
  if (aEntry && aEntry.score > 0) raw += Math.min(10, aEntry.score * 1.15);
  if (gEntry && gEntry.score > 0) raw += Math.min(3.5, gEntry.score * 0.5);
  if (dEntry && dEntry.score > 0) raw += Math.min(1.5, dEntry.score * 0.4);
  // Smooth cap so taste ONLY acts as a tie-breaker within the same relevance tier
  return Math.min(14, raw);
}

export function rerankSearchResultsByTaste(
  results: HierarchicalSearchResult,
  query: string,
  profile: MusicTasteProfile,
  options: { enabled: boolean; strictOfficialOnly: boolean }
): HierarchicalSearchResult {
  if (!options.enabled || profile.totalSignals <= 0 || !query.trim()) {
    return results;
  }

  // Never relax Step 8 unofficial exclusion rules during reranking
  const safeTracks = options.strictOfficialOnly
    ? results.tracks.filter(
        (t) => !isUnofficialTrackCandidate(`${t.title} ${t.artist} ${t.album}`, query)
      )
    : results.tracks;

  const rerankedTracks = safeTracks
    .map((track, origIdx) => {
      const rel = computeQueryRelevance(query, track.title, track.artist, track.album);
      // Primary relevance tier (bucket width 15) dominates strictly
      const relTier = Math.floor(rel / 15);
      const tasteBoost =
        rel >= MIN_RELEVANCE_FOR_TASTE_BOOST
          ? computeItemTasteAffinity(profile, track.artist, track.genre, track.year)
          : 0;
      return { track, origIdx, relTier, rel, tasteBoost };
    })
    .sort((a, b) => {
      if (b.relTier !== a.relTier) return b.relTier - a.relTier;
      const scoreDiff = (b.rel + b.tasteBoost) - (a.rel + a.tasteBoost);
      if (Math.abs(scoreDiff) > 0.25) return scoreDiff;
      return a.origIdx - b.origIdx;
    })
    .map((x) => x.track);

  const rerankedArtists = results.artists
    .map((artist, origIdx) => {
      const rel = computeQueryRelevance(query, artist.name, artist.name);
      const relTier = Math.floor(rel / 15);
      const tasteBoost =
        rel >= MIN_RELEVANCE_FOR_TASTE_BOOST
          ? computeItemTasteAffinity(profile, artist.name, artist.genre)
          : 0;
      return { artist, origIdx, relTier, rel, tasteBoost };
    })
    .sort((a, b) => {
      if (b.relTier !== a.relTier) return b.relTier - a.relTier;
      const scoreDiff = (b.rel + b.tasteBoost) - (a.rel + a.tasteBoost);
      if (Math.abs(scoreDiff) > 0.25) return scoreDiff;
      return a.origIdx - b.origIdx;
    })
    .map((x) => x.artist);

  const rerankedAlbums = results.albums
    .map((album, origIdx) => {
      const rel = computeQueryRelevance(query, album.title, album.artist);
      const relTier = Math.floor(rel / 15);
      const tasteBoost =
        rel >= MIN_RELEVANCE_FOR_TASTE_BOOST
          ? computeItemTasteAffinity(profile, album.artist, album.genre, album.year)
          : 0;
      return { album, origIdx, relTier, rel, tasteBoost };
    })
    .sort((a, b) => {
      if (b.relTier !== a.relTier) return b.relTier - a.relTier;
      const scoreDiff = (b.rel + b.tasteBoost) - (a.rel + a.tasteBoost);
      if (Math.abs(scoreDiff) > 0.25) return scoreDiff;
      return a.origIdx - b.origIdx;
    })
    .map((x) => x.album);

  return {
    artists: rerankedArtists,
    albums: rerankedAlbums,
    tracks: rerankedTracks,
  };
}

/**
 * Pick 1–2 concrete search seed queries derived solely from the user's top taste signals
 * (used to fetch fresh candidate tracks for the Browse "Recommended" shelf).
 */
export function buildRecommendationSeedQueries(profile: MusicTasteProfile): string[] {
  if (profile.totalSignals <= 0) return [];
  const seeds: string[] = [];
  for (const art of profile.topArtists.slice(0, 2)) {
    if (art.name && !seeds.includes(art.name)) {
      seeds.push(art.name);
    }
  }
  if (seeds.length < 2 && profile.topGenres.length > 0) {
    const g = profile.topGenres[0].label;
    if (g && !seeds.includes(g)) seeds.push(g);
  }
  return seeds;
}

/**
 * Score & filter candidate tracks into strictly explainable recommendations.
 * Any candidate without an explicit positive taste reason is excluded (zero fabricated recs).
 */
export function buildReasonedRecommendations(
  candidates: MonochromeTrack[],
  profile: MusicTasteProfile,
  options: { strictOfficialOnly: boolean; limit?: number }
): ReasonedRecommendationItem[] {
  if (profile.totalSignals <= 0 || candidates.length === 0) return [];
  const limit = options.limit ?? 8;
  const seenKeys = new Set<string>();
  const scored: ReasonedRecommendationItem[] = [];

  for (const tr of candidates) {
    if (!tr || !tr.title) continue;
    if (
      options.strictOfficialOnly &&
      isUnofficialTrackCandidate(`${tr.title} ${tr.artist} ${tr.album}`)
    ) {
      continue;
    }

    const dedupKey = `${normalizeTrackCore(tr.title)}::${normalizeArtistKey(tr.artist)}`;
    if (!dedupKey || seenKeys.has(dedupKey)) continue;

    const aKey = normalizeArtistKey(tr.artist);
    const aEntry = aKey ? profile.artistScores[aKey] : undefined;
    const gNorm = normalizeGenre(tr.genre);
    const gEntry = gNorm ? profile.genreScores[gNorm.key] : undefined;
    const dec = normalizeDecade(tr.year);
    const dEntry = dec ? profile.decadeScores[String(dec)] : undefined;

    const alreadyHeard = profile.heardTrackIds.has(tr.id);
    const freshnessBonus = alreadyHeard ? 0 : 2.5;

    let reasonType: ReasonedRecommendationItem['reasonType'] | null = null;
    let reasonJa = '';
    let reasonEn = '';
    let totalScore = 0;

    if (aEntry && aEntry.score > 0.5) {
      totalScore = aEntry.score * 2.0 + freshnessBonus;
      if (aEntry.favoriteCount > 0 || aEntry.playlistCount > 0) {
        reasonType = 'artist-favorite';
        reasonJa = alreadyHeard
          ? `「${aEntry.name}」をお気に入り・プレイリストに登録しているため`
          : `「${aEntry.name}」をお気に入り登録しているため（別の楽曲）`;
        reasonEn = alreadyHeard
          ? `Because you saved ${aEntry.name} to Favorites / Playlists`
          : `More from ${aEntry.name}, who you favorited`;
      } else {
        reasonType = 'artist-frequent';
        reasonJa = alreadyHeard
          ? `「${aEntry.name}」をよく聴いているため`
          : `「${aEntry.name}」をよく聴いているため（別の楽曲）`;
        reasonEn = alreadyHeard
          ? `Because you listen to ${aEntry.name} often`
          : `Another song by ${aEntry.name}, who you listen to often`;
      }
    } else if (gEntry && gEntry.score > 0.6) {
      totalScore = gEntry.score * 1.4 + freshnessBonus;
      reasonType = 'genre';
      reasonJa = `よく聴くジャンル「${gEntry.label}」に近いため`;
      reasonEn = `Matches your top genre: ${gEntry.label}`;
    } else if (dEntry && dEntry.score > 0.8) {
      totalScore = dEntry.score * 1.1 + freshnessBonus;
      reasonType = 'decade';
      reasonJa = `よく聴く年代（${dEntry.decade}年代）の楽曲のため`;
      reasonEn = `Matches your preferred era (${dEntry.decade}s)`;
    }

    // Strict honesty: never emit an item without a concrete reason
    if (!reasonType || totalScore <= 0) continue;

    seenKeys.add(dedupKey);
    scored.push({
      track: tr,
      score: totalScore,
      reasonType,
      reasonJa,
      reasonEn,
    });
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function getArtistRecommendationSummary(
  artist: MusicArtistCard,
  profile: MusicTasteProfile
): { ja: string; en: string } | null {
  const key = normalizeArtistKey(artist.name);
  const entry = key ? profile.artistScores[key] : undefined;
  if (!entry || entry.score <= 0.5) return null;
  if (entry.favoriteCount > 0) {
    return { ja: 'お気に入り', en: 'Favorited' };
  }
  return { ja: 'よく聴くアーティスト', en: 'Frequently played' };
}

/* ============================================================================
   Blended Home Mix Engine (Discovery + Same Artist + Collaborations)
   ============================================================================ */

export type MixedHomeFeedKind = 'discovery' | 'same-artist' | 'collab' | 'trending';

export interface MixedHomeFeedItem {
  track: MonochromeTrack;
  mixKind: MixedHomeFeedKind;
  captionJa: string;
  captionEn: string;
}

const COLLAB_TITLE_RE = /\b(?:feat\.?|ft\.?|with|featuring|vs\.?)\b|[×x＆&]/i;
const COLLAB_ARTIST_SPLIT_RE = /[,、/&×]|\b(?:feat\.?|ft\.?|with|and)\b/i;

export function isCollabTrack(track: MonochromeTrack): boolean {
  const title = String(track.title || '');
  const artist = String(track.artist || '');
  if (COLLAB_TITLE_RE.test(title)) return true;
  if (COLLAB_ARTIST_SPLIT_RE.test(artist)) {
    // Avoid false positives for single band names like "Simon & Garfunkel" if short
    const parts = artist.split(/[,、/×]|\b(?:feat\.?|ft\.?|with)\b/i).filter((p) => p.trim().length > 0);
    if (parts.length >= 2) return true;
    if (/\b(?:feat\.?|ft\.?|with)\b/i.test(artist)) return true;
  }
  return false;
}

/**
 * Returns diversified seed queries for the Home mixed feed:
 * - Same-artist queries (top artists from local taste)
 * - Collaboration queries (`<artist> feat`)
 * - Discovery / similar vibe queries (top genre or fresh curated vibes)
 */
export function getBlendedMixSeedQueries(profile: MusicTasteProfile): {
  artistSeeds: string[];
  collabSeeds: string[];
  discoverySeeds: string[];
} {
  const artistSeeds: string[] = [];
  for (const art of profile.topArtists.slice(0, 3)) {
    if (art.score > 0.4 && art.name) {
      artistSeeds.push(art.name);
    }
  }

  const collabSeeds: string[] = [];
  if (artistSeeds.length > 0) {
    collabSeeds.push(`${artistSeeds[0]} feat`);
    if (artistSeeds[1]) collabSeeds.push(`${artistSeeds[1]} feat`);
  } else {
    collabSeeds.push('feat pop 2025');
  }

  const discoverySeeds: string[] = [];
  for (const g of profile.topGenres.slice(0, 2)) {
    if (g.score > 0.4 && g.label) {
      discoverySeeds.push(`${g.label} hits`);
    }
  }
  const fallbackDiscoveries = ['J-Pop 2025', 'City Pop Chill', 'Global Pop Hits', 'Indie Pop'];
  for (const fb of fallbackDiscoveries) {
    if (discoverySeeds.length >= 2) break;
    if (!discoverySeeds.some((q) => q.toLowerCase() === fb.toLowerCase())) {
      discoverySeeds.push(fb);
    }
  }

  return { artistSeeds, collabSeeds, discoverySeeds };
}

/**
 * Interleaves same-artist tracks, collaboration tracks, and similar-vibe discovery tracks
 * into a single seamless Home feed (no siloed separate shelf), guarding against duplicate
 * tracks and avoiding back-to-back repetition of the exact same primary artist.
 */
export function buildBlendedHomeMix(input: {
  sameArtistPool: MonochromeTrack[];
  collabPool: MonochromeTrack[];
  discoveryPool: MonochromeTrack[];
  fallbackPool: MonochromeTrack[];
  profile: MusicTasteProfile;
  strictOfficialOnly: boolean;
  limit?: number;
  shuffleSalt?: number;
}): MixedHomeFeedItem[] {
  const limit = input.limit ?? 24;
  const seenKeys = new Set<string>();

  const filterAndDedup = (tracks: MonochromeTrack[]): MonochromeTrack[] => {
    const out: MonochromeTrack[] = [];
    for (const tr of tracks) {
      if (!tr || !tr.title) continue;
      if (
        input.strictOfficialOnly &&
        isUnofficialTrackCandidate(`${tr.title} ${tr.artist} ${tr.album}`)
      ) {
        continue;
      }
      const key = `${normalizeTrackCore(tr.title)}::${normalizeArtistKey(tr.artist)}`;
      if (!key || seenKeys.has(key)) continue;
      seenKeys.add(key);
      out.push(tr);
    }
    return out;
  };

  // Partition combined candidates into clean semantic buckets
  const allRaw = [
    ...input.collabPool,
    ...input.sameArtistPool,
    ...input.discoveryPool,
    ...input.fallbackPool,
  ];
  const uniqueTracks = filterAndDedup(allRaw);

  const collabBucket: MixedHomeFeedItem[] = [];
  const sameArtistBucket: MixedHomeFeedItem[] = [];
  const discoveryBucket: MixedHomeFeedItem[] = [];
  const trendingBucket: MixedHomeFeedItem[] = [];

  for (const tr of uniqueTracks) {
    const aKey = normalizeArtistKey(tr.artist);
    const aEntry = aKey ? input.profile.artistScores[aKey] : undefined;
    const gNorm = normalizeGenre(tr.genre);
    const gEntry = gNorm ? input.profile.genreScores[gNorm.key] : undefined;
    const alreadyHeard = input.profile.heardTrackIds.has(tr.id);

    if (isCollabTrack(tr)) {
      collabBucket.push({
        track: tr,
        mixKind: 'collab',
        captionJa: aEntry && aEntry.score > 0.4 ? `${aEntry.name} 参加コラボ` : 'コラボ楽曲',
        captionEn: aEntry && aEntry.score > 0.4 ? `Collab with ${aEntry.name}` : 'Collaboration',
      });
    } else if (aEntry && aEntry.score > 0.4) {
      sameArtistBucket.push({
        track: tr,
        mixKind: 'same-artist',
        captionJa: alreadyHeard ? `${aEntry.name}` : `${aEntry.name} の別の曲`,
        captionEn: alreadyHeard ? aEntry.name : `More from ${aEntry.name}`,
      });
    } else if (gEntry && gEntry.score > 0.4) {
      discoveryBucket.push({
        track: tr,
        mixKind: 'discovery',
        captionJa: `${gEntry.label} 系の新しい発見`,
        captionEn: `Similar vibe · ${gEntry.label}`,
      });
    } else if (!alreadyHeard) {
      discoveryBucket.push({
        track: tr,
        mixKind: 'discovery',
        captionJa: '雰囲気が近い新着・発見',
        captionEn: 'Fresh discovery',
      });
    } else {
      trendingBucket.push({
        track: tr,
        mixKind: 'trending',
        captionJa: 'ピックアップ',
        captionEn: 'Featured',
      });
    }
  }

  // Deterministic lightweight rotation when user taps Refresh
  const rotate = <T,>(arr: T[], salt: number): T[] => {
    if (arr.length <= 1 || !salt) return arr;
    const offset = ((salt * 3) % arr.length + arr.length) % arr.length;
    return [...arr.slice(offset), ...arr.slice(0, offset)];
  };

  const salt = input.shuffleSalt ?? 0;
  const qDiscovery = rotate(discoveryBucket, salt);
  const qSame = rotate(sameArtistBucket, salt);
  const qCollab = rotate(collabBucket, salt);
  const qTrending = rotate(trendingBucket, salt);

  // Interleave pattern: Discovery -> Same Artist -> Collab -> Discovery -> Same Artist -> Discovery
  const pattern: MixedHomeFeedItem[][] = [
    qDiscovery,
    qSame,
    qCollab,
    qDiscovery,
    qSame,
    qCollab,
    qTrending,
  ];

  const mixed: MixedHomeFeedItem[] = [];
  const artistCount = new Map<string, number>();
  let lastArtistKey = '';
  let safety = 0;

  while (mixed.length < limit && safety < 240) {
    let addedThisRound = false;
    for (const bucket of pattern) {
      if (mixed.length >= limit) break;
      if (bucket.length === 0) continue;
      // Pick first item whose primary artist isn't identical to previous & doesn't exceed 3 tracks
      let chosenIdx = bucket.findIndex((item) => {
        const ak = normalizeArtistKey(item.track.artist);
        return ak !== lastArtistKey && (artistCount.get(ak) || 0) < 3;
      });
      if (chosenIdx < 0) chosenIdx = 0;
      const [picked] = bucket.splice(chosenIdx, 1);
      const ak = normalizeArtistKey(picked.track.artist);
      artistCount.set(ak, (artistCount.get(ak) || 0) + 1);
      lastArtistKey = ak;
      mixed.push(picked);
      addedThisRound = true;
    }
    if (!addedThisRound) break;
    safety += 1;
  }

  return mixed;
}

