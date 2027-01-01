/**
 * GlassiumOS 6 — Verified IndexedDB Migration Service (Step 8-3)
 *
 * Safely moves heavy custom wallpaper data URLs and virtual FS text/data bodies
 * out of localStorage into IndexedDB (`glassium_os6_assets_db`).
 *
 * Safety invariant: an inline value is NEVER stripped from localStorage until
 * it has been written to IndexedDB AND verified via read-back match.
 * On any failure, the original localStorage value stays completely intact.
 */

import type { VirtualFile, VirtualFolder, VirtualNode } from './fileSystem';
import {
  listLocalAssetKeys,
  loadLocalTextAsset,
  saveLocalTextAsset,
} from './cloudSyncService';
import { safeSetJson } from './storageGuard';

export const IDB_MIGRATION_STATUS_KEY = 'glassium_idb_migration_status_v1';
export const IDB_MIGRATION_EVENT = 'glassium:idb-migration-status';

export const WALLPAPER_IDB_PREFIX = 'wallpaper:';
export const FS_CONTENT_IDB_PREFIX = 'fs-content:';
const INLINE_FS_MIGRATE_THRESHOLD_BYTES = 256;

export interface CustomWallpaperLike {
  id: string;
  name: string;
  dataUrl: string;
  idbAssetId?: string;
}

export interface IdbMigrationStatus {
  lastRunAt: number;
  wallpapersMigrated: number;
  wallpapersFailed: number;
  filesMigrated: number;
  filesFailed: number;
  missingLocalFiles: number;
  lastError?: string;
}

let cachedStatus: IdbMigrationStatus | null = null;

export function getIdbMigrationStatus(): IdbMigrationStatus | null {
  if (cachedStatus) return cachedStatus;
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(IDB_MIGRATION_STATUS_KEY);
    if (!raw) return null;
    cachedStatus = JSON.parse(raw) as IdbMigrationStatus;
    return cachedStatus;
  } catch {
    return null;
  }
}

export function saveIdbMigrationStatus(next: IdbMigrationStatus): void {
  cachedStatus = next;
  safeSetJson(IDB_MIGRATION_STATUS_KEY, next, { silent: true });
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent<IdbMigrationStatus>(IDB_MIGRATION_EVENT, { detail: next }));
    }
  } catch {
    // ignore event errors
  }
}

export function getWallpaperIdbKey(wallpaperId: string): string {
  return `${WALLPAPER_IDB_PREFIX}${wallpaperId}`;
}

export function getFsContentIdbKey(fileId: string): string {
  return `${FS_CONTENT_IDB_PREFIX}${fileId}`;
}

/**
 * Migrate custom wallpaper data URLs into IndexedDB with read-back verification.
 * Returns updated lightweight metadata list + hydrated runtime map (id -> dataUrl).
 */
export async function migrateCustomWallpapersToIdb<T extends CustomWallpaperLike>(
  wallpapers: T[]
): Promise<{
  persistedList: T[];
  hydratedList: T[];
  migratedCount: number;
  failedCount: number;
  lastError?: string;
}> {
  const persistedList: T[] = [];
  const hydratedList: T[] = [];
  let migratedCount = 0;
  let failedCount = 0;
  let lastError: string | undefined;

  for (const wp of wallpapers) {
    const key = wp.idbAssetId || getWallpaperIdbKey(wp.id);

    // Already stored in IDB — hydrate if runtime dataUrl is missing
    if (wp.idbAssetId && (!wp.dataUrl || !wp.dataUrl.startsWith('data:'))) {
      const loaded = await loadLocalTextAsset(wp.idbAssetId);
      persistedList.push({ ...wp, idbAssetId: wp.idbAssetId, dataUrl: '' });
      hydratedList.push(loaded ? { ...wp, idbAssetId: wp.idbAssetId, dataUrl: loaded } : wp);
      continue;
    }

    // Inline data URL -> move to IDB and verify exact read-back match
    if (wp.dataUrl && wp.dataUrl.startsWith('data:')) {
      try {
        await saveLocalTextAsset(key, wp.name || wp.id, wp.dataUrl, 'text/plain;charset=utf-8');
        const verified = await loadLocalTextAsset(key);
        if (verified !== wp.dataUrl) {
          throw new Error(`Read-back verification mismatch for wallpaper "${wp.name}"`);
        }
        migratedCount++;
        persistedList.push({ ...wp, idbAssetId: key, dataUrl: '' });
        hydratedList.push({ ...wp, idbAssetId: key, dataUrl: wp.dataUrl });
      } catch (err) {
        failedCount++;
        lastError = err instanceof Error ? err.message : String(err);
        // Preserve original inline dataUrl on failure!
        persistedList.push(wp);
        hydratedList.push(wp);
      }
      continue;
    }

    persistedList.push(wp);
    hydratedList.push(wp);
  }

  return { persistedList, hydratedList, migratedCount, failedCount, lastError };
}

/**
 * Walk a VirtualFolder tree and migrate inline file bodies (> 256 bytes) into
 * IndexedDB with exact read-back verification before stripping from localStorage.
 */
export async function migrateFileSystemContentToIdb(root: VirtualFolder): Promise<{
  sanitizedTree: VirtualFolder;
  migratedCount: number;
  failedCount: number;
  lastError?: string;
}> {
  let migratedCount = 0;
  let failedCount = 0;
  let lastError: string | undefined;

  const visitNode = async (node: VirtualNode): Promise<VirtualNode> => {
    if (node.kind === 'folder') {
      const nextChildren: VirtualNode[] = [];
      for (const child of node.children) {
        nextChildren.push(await visitNode(child));
      }
      return { ...node, children: nextChildren };
    }

    const file: VirtualFile = node;
    const raw = typeof file.content === 'string' ? file.content : '';
    const isRemoteOnlyUrl =
      raw.startsWith('https://') || raw.startsWith('http://') || raw.startsWith('/');
    const isBlobUrl = raw.startsWith('blob:');
    const shouldMigrateBody =
      !isRemoteOnlyUrl &&
      !isBlobUrl &&
      raw.length >= INLINE_FS_MIGRATE_THRESHOLD_BYTES;

    if (!shouldMigrateBody) {
      return file;
    }

    const assetKey = file.localAssetId || getFsContentIdbKey(file.id);
    try {
      await saveLocalTextAsset(assetKey, file.name, raw, 'text/plain;charset=utf-8');
      const verified = await loadLocalTextAsset(assetKey);
      if (verified !== raw) {
        throw new Error(`Read-back verification mismatch for file "${file.name}"`);
      }
      migratedCount++;
      return {
        ...file,
        localAssetId: assetKey,
        contentInIdb: true,
        content: '',
        sizeBytes: file.sizeBytes || new TextEncoder().encode(raw).length,
      };
    } catch (err) {
      failedCount++;
      lastError = err instanceof Error ? err.message : String(err);
      // Keep inline content intact on failure!
      return file;
    }
  };

  const sanitizedTree = (await visitNode(root)) as VirtualFolder;
  return { sanitizedTree, migratedCount, failedCount, lastError };
}

/**
 * Resolve a file node's body transparently from inline content, IndexedDB, or remote URL.
 */
export async function hydrateFileNodeContent(file: VirtualFile): Promise<{
  content: string | null;
  source: 'inline' | 'idb' | 'remote' | 'missing';
}> {
  if (file.content && file.content.trim().length > 0) {
    return {
      content: file.content,
      source: /^https?:\/\//i.test(file.content) ? 'remote' : 'inline',
    };
  }
  const key = file.localAssetId || (file.contentInIdb ? getFsContentIdbKey(file.id) : '');
  if (key) {
    const loaded = await loadLocalTextAsset(key);
    if (loaded !== null) {
      return { content: loaded, source: 'idb' };
    }
  }
  if (file.storageUrl && /^https?:\/\//i.test(file.storageUrl)) {
    return { content: file.storageUrl, source: 'remote' };
  }
  return { content: null, source: 'missing' };
}

/**
 * Identify virtual files whose metadata exists (e.g. synced from another device
 * or migrated previously) but whose actual body is missing from both IndexedDB
 * and remote storageUrl.
 */
export async function findMissingLocalFileIds(root: VirtualFolder): Promise<Set<string>> {
  const keys = await listLocalAssetKeys();
  const missing = new Set<string>();

  const walk = (node: VirtualNode) => {
    if (node.kind === 'folder') {
      node.children.forEach(walk);
      return;
    }
    const hasInline = typeof node.content === 'string' && node.content.length > 0;
    const hasRemote =
      typeof node.storageUrl === 'string' && /^https?:\/\//i.test(node.storageUrl);
    const idbKey =
      node.localAssetId || (node.contentInIdb ? getFsContentIdbKey(node.id) : '');
    const hasIdb = Boolean(idbKey && keys.has(idbKey));

    // Only flag files that claim to be IDB-backed, synced, or have a localAssetId yet lack any body
    const expectsBody =
      Boolean(node.contentInIdb) ||
      Boolean(node.localAssetId) ||
      node.syncStatus === 'synced';
    if (expectsBody && !hasInline && !hasRemote && !hasIdb) {
      missing.add(node.id);
    }
  };

  walk(root);
  return missing;
}
