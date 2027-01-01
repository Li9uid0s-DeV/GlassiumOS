/**
 * GlassiumOS 6 — Storage Persistence & Quota Guard (Step 8-1)
 *
 * Centralizes safe localStorage writes, automatic oldest-history pruning on
 * quota exhaustion, browser storage usage/quota estimation, persistent-storage
 * requests, and throttled UI event emission so write failures are never silent.
 */

export const STORAGE_GUARD_EVENT = 'glassium:storage-guard';

export const STORAGE_LIMITS = {
  aiConversationsMaxCount: 25,
  aiMessagesPerConvMax: 40,
  aiStorageMaxBytes: 800 * 1024, // 800 KB
  musicHistoryMaxCount: 200,
  musicHistoryMaxBytes: 450 * 1024, // 450 KB
  musicTasteEventsMaxCount: 300,
  gameHistoryMaxCount: 120,
  gameHistoryMaxBytes: 180 * 1024, // 180 KB
  calcHistoryMaxCount: 30,
  unmergedGroupsMaxCount: 500,
} as const;

export const MANAGED_STORAGE_KEYS = {
  aiConversations: 'glasis_ai_conversations_v3',
  musicHistory: 'glassium_music_v6_history',
  musicTasteEvents: 'glassium_music_taste_events_v1',
  gameHistory: 'glassium_game_history_v1',
  calcHistory: 'liquidos_calc_history',
  unmergedGroups: 'glassium_gamehub_unmerged_groups_v1',
} as const;

export interface StorageGuardEventDetail {
  kind: 'pruned' | 'failed';
  key: string;
  bytes: number;
  quotaExceeded: boolean;
  prunedKeys: string[];
  reason: string;
  timestamp: number;
}

export interface SafeSetItemResult {
  ok: boolean;
  pruned: boolean;
  prunedKeys: string[];
  quotaExceeded: boolean;
  bytes: number;
  error?: string;
}

export interface StorageBreakdownBytes {
  totalLocalStorage: number;
  aiHistory: number;
  musicHistory: number;
  musicTaste: number;
  gameHistory: number;
  other: number;
}

export interface StorageEstimateInfo {
  supported: boolean;
  persistedSupported: boolean;
  persisted: boolean | null;
  usageBytes: number | null;
  quotaBytes: number | null;
  usageRatio: number | null;
  localStorageKeyCount: number;
  breakdown: StorageBreakdownBytes;
  measuredAt: number;
}

export function estimateUtf8Bytes(text: string): number {
  if (!text) return 0;
  try {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(text).length;
    }
  } catch {
    // fallback below
  }
  return text.length * 2;
}

export function formatStorageBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) {
    return '—';
  }
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 1 : 2)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number; message?: string };
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014 ||
    (typeof e.message === 'string' && /quota|storage.*full/i.test(e.message))
  );
}

const lastEventAtByKey = new Map<string, number>();
let lastGuardEvent: StorageGuardEventDetail | null = null;

export function getLastStorageGuardEvent(): StorageGuardEventDetail | null {
  return lastGuardEvent;
}

function emitStorageGuardEvent(detail: StorageGuardEventDetail): void {
  lastGuardEvent = detail;
  if (typeof window === 'undefined') return;
  const throttleKey = `${detail.kind}:${detail.key}`;
  const now = Date.now();
  const prev = lastEventAtByKey.get(throttleKey) || 0;
  // Throttle duplicate alerts for the same key/kind to 8 seconds
  if (now - prev < 8000) return;
  lastEventAtByKey.set(throttleKey, now);
  try {
    window.dispatchEvent(new CustomEvent<StorageGuardEventDetail>(STORAGE_GUARD_EVENT, { detail }));
  } catch {
    // ignore event dispatch errors in restricted environments
  }
}

/**
 * Trim an array-based history JSON payload until both item count and byte size
 * satisfy explicit bounds (keeps items at index 0..n-1 when newestFirst=true,
 * otherwise keeps the tail).
 */
export function trimArrayByCountAndBytes<T>(
  items: T[],
  maxCount: number,
  maxBytes: number,
  newestFirst = true
): T[] {
  let current = newestFirst ? items.slice(0, maxCount) : items.slice(-maxCount);
  while (current.length > 0 && estimateUtf8Bytes(JSON.stringify(current)) > maxBytes) {
    const nextLen = Math.max(0, Math.floor(current.length * 0.75));
    current = newestFirst ? current.slice(0, nextLen) : current.slice(-nextLen);
  }
  return current;
}

/**
 * Trim a Record<string, { lastPlayedAt?: number }> game history map by count & bytes.
 */
export function trimGameHistoryMap<T extends { lastPlayedAt?: number }>(
  map: Record<string, T>,
  maxCount = STORAGE_LIMITS.gameHistoryMaxCount,
  maxBytes = STORAGE_LIMITS.gameHistoryMaxBytes
): Record<string, T> {
  const entries = Object.entries(map).sort(
    (a, b) => Number(b[1]?.lastPlayedAt || 0) - Number(a[1]?.lastPlayedAt || 0)
  );
  let limited = entries.slice(0, maxCount);
  while (
    limited.length > 0 &&
    estimateUtf8Bytes(JSON.stringify(Object.fromEntries(limited))) > maxBytes
  ) {
    const nextLen = Math.max(0, Math.floor(limited.length * 0.75));
    limited = limited.slice(0, nextLen);
  }
  return Object.fromEntries(limited);
}

/**
 * Automatically trims oldest low-priority histories in localStorage to free space
 * when QuotaExceededError occurs.
 */
export function pruneOldHistories(excludeKey?: string): string[] {
  if (typeof window === 'undefined') return [];
  const prunedKeys: string[] = [];

  const shrinkArrayKey = (key: string, keepRatio: number, newestFirst: boolean) => {
    if (key === excludeKey) return;
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw || raw.length < 256) return;
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length <= 2) return;
      const targetLen = Math.max(1, Math.floor(parsed.length * keepRatio));
      const next = newestFirst ? parsed.slice(0, targetLen) : parsed.slice(-targetLen);
      window.localStorage.setItem(key, JSON.stringify(next));
      prunedKeys.push(key);
    } catch {
      // If corrupted JSON eats space, skip silently rather than crashing
    }
  };

  shrinkArrayKey(MANAGED_STORAGE_KEYS.calcHistory, 0.4, true);
  shrinkArrayKey(MANAGED_STORAGE_KEYS.unmergedGroups, 0.4, false);
  shrinkArrayKey(MANAGED_STORAGE_KEYS.musicTasteEvents, 0.5, true);
  shrinkArrayKey(MANAGED_STORAGE_KEYS.musicHistory, 0.5, true);
  shrinkArrayKey(MANAGED_STORAGE_KEYS.aiConversations, 0.5, true);

  if (MANAGED_STORAGE_KEYS.gameHistory !== excludeKey) {
    try {
      const raw = window.localStorage.getItem(MANAGED_STORAGE_KEYS.gameHistory);
      if (raw && raw.length >= 256) {
        const parsed = JSON.parse(raw) as Record<string, { lastPlayedAt?: number }>;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const entries = Object.entries(parsed).sort(
            (a, b) => Number(b[1]?.lastPlayedAt || 0) - Number(a[1]?.lastPlayedAt || 0)
          );
          if (entries.length > 10) {
            const targetLen = Math.max(10, Math.floor(entries.length * 0.5));
            window.localStorage.setItem(
              MANAGED_STORAGE_KEYS.gameHistory,
              JSON.stringify(Object.fromEntries(entries.slice(0, targetLen)))
            );
            prunedKeys.push(MANAGED_STORAGE_KEYS.gameHistory);
          }
        }
      }
    } catch {
      // ignore
    }
  }

  return prunedKeys;
}

/**
 * Safe localStorage.setItem wrapper that returns explicit success/failure status,
 * auto-prunes oldest histories on QuotaExceededError and retries once, and emits
 * a throttled event so OS notifications surface any prune or failure visibly.
 */
export function safeSetItem(
  key: string,
  value: string,
  options?: { allowPrune?: boolean; silent?: boolean }
): SafeSetItemResult {
  const bytes = estimateUtf8Bytes(value);
  if (typeof window === 'undefined' || !window.localStorage) {
    return {
      ok: false,
      pruned: false,
      prunedKeys: [],
      quotaExceeded: false,
      bytes,
      error: 'localStorage unavailable',
    };
  }

  try {
    window.localStorage.setItem(key, value);
    return { ok: true, pruned: false, prunedKeys: [], quotaExceeded: false, bytes };
  } catch (err) {
    const quota = isQuotaError(err);
    const reason = err instanceof Error ? err.message : String(err || 'Storage write failed');

    if (quota && options?.allowPrune !== false) {
      const prunedKeys = pruneOldHistories(key);
      if (prunedKeys.length > 0) {
        try {
          window.localStorage.setItem(key, value);
          if (!options?.silent) {
            emitStorageGuardEvent({
              kind: 'pruned',
              key,
              bytes,
              quotaExceeded: true,
              prunedKeys,
              reason,
              timestamp: Date.now(),
            });
          }
          return {
            ok: true,
            pruned: true,
            prunedKeys,
            quotaExceeded: true,
            bytes,
          };
        } catch (retryErr) {
          const retryReason =
            retryErr instanceof Error ? retryErr.message : String(retryErr || reason);
          if (!options?.silent) {
            emitStorageGuardEvent({
              kind: 'failed',
              key,
              bytes,
              quotaExceeded: isQuotaError(retryErr) || quota,
              prunedKeys,
              reason: retryReason,
              timestamp: Date.now(),
            });
          }
          return {
            ok: false,
            pruned: true,
            prunedKeys,
            quotaExceeded: isQuotaError(retryErr) || quota,
            bytes,
            error: retryReason,
          };
        }
      }
    }

    if (!options?.silent) {
      emitStorageGuardEvent({
        kind: 'failed',
        key,
        bytes,
        quotaExceeded: quota,
        prunedKeys: [],
        reason,
        timestamp: Date.now(),
      });
    }
    return {
      ok: false,
      pruned: false,
      prunedKeys: [],
      quotaExceeded: quota,
      bytes,
      error: reason,
    };
  }
}

export function safeSetJson(
  key: string,
  value: unknown,
  options?: { allowPrune?: boolean; silent?: boolean }
): SafeSetItemResult {
  try {
    return safeSetItem(key, JSON.stringify(value), options);
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'JSON serialization failed';
    return {
      ok: false,
      pruned: false,
      prunedKeys: [],
      quotaExceeded: false,
      bytes: 0,
      error: reason,
    };
  }
}

export function measureLocalStorageBreakdown(): {
  keyCount: number;
  breakdown: StorageBreakdownBytes;
} {
  const breakdown: StorageBreakdownBytes = {
    totalLocalStorage: 0,
    aiHistory: 0,
    musicHistory: 0,
    musicTaste: 0,
    gameHistory: 0,
    other: 0,
  };
  if (typeof window === 'undefined' || !window.localStorage) {
    return { keyCount: 0, breakdown };
  }
  let keyCount = 0;
  try {
    keyCount = window.localStorage.length;
    for (let i = 0; i < keyCount; i++) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      const v = window.localStorage.getItem(k) || '';
      const bytes = estimateUtf8Bytes(k) + estimateUtf8Bytes(v);
      breakdown.totalLocalStorage += bytes;
      if (k === MANAGED_STORAGE_KEYS.aiConversations) {
        breakdown.aiHistory += bytes;
      } else if (k === MANAGED_STORAGE_KEYS.musicHistory) {
        breakdown.musicHistory += bytes;
      } else if (k === MANAGED_STORAGE_KEYS.musicTasteEvents) {
        breakdown.musicTaste += bytes;
      } else if (k === MANAGED_STORAGE_KEYS.gameHistory) {
        breakdown.gameHistory += bytes;
      } else {
        breakdown.other += bytes;
      }
    }
  } catch {
    // ignore storage access issues
  }
  return { keyCount, breakdown };
}

export async function getStorageEstimateInfo(): Promise<StorageEstimateInfo> {
  const { keyCount, breakdown } = measureLocalStorageBreakdown();
  const hasNav = typeof navigator !== 'undefined' && Boolean(navigator.storage);
  const supported = hasNav && typeof navigator.storage.estimate === 'function';
  const persistedSupported = hasNav && typeof navigator.storage.persisted === 'function';

  let persisted: boolean | null = null;
  let usageBytes: number | null = null;
  let quotaBytes: number | null = null;
  let usageRatio: number | null = null;

  if (persistedSupported) {
    try {
      persisted = await navigator.storage.persisted();
    } catch {
      persisted = null;
    }
  }
  if (supported) {
    try {
      const est = await navigator.storage.estimate();
      usageBytes = typeof est.usage === 'number' ? est.usage : null;
      quotaBytes = typeof est.quota === 'number' ? est.quota : null;
      if (usageBytes !== null && quotaBytes !== null && quotaBytes > 0) {
        usageRatio = Math.min(1, usageBytes / quotaBytes);
      }
    } catch {
      // keep null
    }
  }

  return {
    supported,
    persistedSupported,
    persisted,
    usageBytes,
    quotaBytes,
    usageRatio,
    localStorageKeyCount: keyCount,
    breakdown,
    measuredAt: Date.now(),
  };
}

export async function requestPersistentStorage(): Promise<{
  supported: boolean;
  persisted: boolean;
}> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.persist !== 'function'
  ) {
    return { supported: false, persisted: false };
  }
  try {
    const already =
      typeof navigator.storage.persisted === 'function'
        ? await navigator.storage.persisted()
        : false;
    if (already) return { supported: true, persisted: true };
    const granted = await navigator.storage.persist();
    return { supported: true, persisted: Boolean(granted) };
  } catch {
    return { supported: true, persisted: false };
  }
}
