// -------------------------------------------------------------------------
// Glassium Music Local Audio IndexedDB Store
// Persists user-imported local audio files (MP3/FLAC/WAV/M4A/OGG/AAC) in
// browser IndexedDB and exposes live blob: URLs compatible with globalAudio.
// -------------------------------------------------------------------------

import type { AudioQualityTier, MonochromeTrack } from './proxyService';

const DB_NAME = 'glassium_music_local_audio_v1';
const DB_VERSION = 1;
const STORE_NAME = 'audio_files';

export interface LocalAudioRecord {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSec: number;
  mimeType: string;
  formatLabel: string;
  fileSize: number;
  fileName: string;
  addedAt: number;
  blob: Blob;
}

export type LocalAudioMeta = Omit<LocalAudioRecord, 'blob'>;

const activeBlobUrls = new Map<string, string>();

const SUPPORTED_AUDIO_EXTENSIONS = new Set([
  'mp3',
  'flac',
  'wav',
  'm4a',
  'aac',
  'ogg',
  'opus',
  'webm',
  'aiff',
  'aif',
  'alac',
]);

export function isSupportedAudioFile(file: File): boolean {
  if (file.type && file.type.toLowerCase().startsWith('audio/')) return true;
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  return SUPPORTED_AUDIO_EXTENSIONS.has(ext);
}

function inferFormatLabel(file: File): { format: string; qualityTier: AudioQualityTier } {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'flac' || file.type.includes('flac')) {
    return { format: 'FLAC', qualityTier: 'ULTRA HD' };
  }
  if (ext === 'wav' || ext === 'aiff' || ext === 'aif' || file.type.includes('wav')) {
    return { format: 'WAV', qualityTier: 'ULTRA HD' };
  }
  if (ext === 'alac') {
    return { format: 'ALAC', qualityTier: 'ULTRA HD' };
  }
  if (ext === 'm4a' || ext === 'aac') {
    return { format: 'AAC', qualityTier: 'HD' };
  }
  if (ext === 'ogg' || ext === 'opus') {
    return { format: ext.toUpperCase(), qualityTier: 'HD' };
  }
  if (ext === 'mp3' || file.type.includes('mpeg')) {
    return { format: 'MP3', qualityTier: 'HD' };
  }
  return { format: (ext || 'AUDIO').toUpperCase(), qualityTier: 'HD' };
}

function parseFilenameMetadata(fileName: string): { title: string; artist: string } {
  const withoutExt = fileName.replace(/\.[^/.]+$/, '').trim();
  // Strip leading track numbers like "01 - ", "01. ", "1 "
  const cleaned = withoutExt.replace(/^\d{1,3}[\s._-]+/, '').trim() || withoutExt;
  const separators = [' - ', ' — ', ' – ', ' / '];
  for (const sep of separators) {
    const idx = cleaned.indexOf(sep);
    if (idx > 0 && idx < cleaned.length - sep.length) {
      const left = cleaned.slice(0, idx).trim();
      const right = cleaned.slice(idx + sep.length).trim();
      if (left && right) {
        return { artist: left, title: right };
      }
    }
  }
  return { artist: 'ローカルファイル', title: cleaned || 'Untitled Audio' };
}

function extractAudioDuration(blob: Blob): Promise<number> {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') {
    return Promise.resolve(0);
  }
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = new Audio();
    let settled = false;
    const finish = (sec: number) => {
      if (settled) return;
      settled = true;
      audio.src = '';
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(sec) && sec > 0 ? Math.round(sec) : 0);
    };
    const timer = window.setTimeout(() => finish(0), 4000);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      finish(audio.duration);
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      finish(0);
    };
    audio.src = url;
  });
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export async function listLocalAudioFiles(): Promise<LocalAudioMeta[]> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const raw = (req.result || []) as LocalAudioRecord[];
        const metas: LocalAudioMeta[] = raw
          .map((rec) => {
            const { blob: _blob, ...meta } = rec;
            void _blob;
            return meta;
          })
          .sort((a, b) => b.addedAt - a.addedAt);
        resolve(metas);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveLocalAudioFiles(files: File[]): Promise<LocalAudioMeta[]> {
  const audioFiles = files.filter(isSupportedAudioFile);
  if (audioFiles.length === 0) return [];

  const records: LocalAudioRecord[] = [];
  for (const file of audioFiles) {
    const parsed = parseFilenameMetadata(file.name);
    const fmt = inferFormatLabel(file);
    const durationSec = await extractAudioDuration(file);
    const id = `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    records.push({
      id,
      title: parsed.title,
      artist: parsed.artist,
      album: 'ローカルライブラリ',
      durationSec,
      mimeType: file.type || 'audio/mpeg',
      formatLabel: fmt.format,
      fileSize: file.size,
      fileName: file.name,
      addedAt: Date.now(),
      blob: file,
    });
  }

  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const rec of records) {
      store.put(rec);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to store local audio'));
  });

  return records.map((rec) => {
    const { blob: _blob, ...meta } = rec;
    void _blob;
    return meta;
  });
}

export async function deleteLocalAudioFile(id: string): Promise<void> {
  const existingUrl = activeBlobUrls.get(id);
  if (existingUrl) {
    try {
      URL.revokeObjectURL(existingUrl);
    } catch {
      // ignore
    }
    activeBlobUrls.delete(id);
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function getLocalAudioBlobUrl(id: string): Promise<string | null> {
  const cached = activeBlobUrls.get(id);
  if (cached) return cached;
  try {
    const db = await openDb();
    const rec = await new Promise<LocalAudioRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as LocalAudioRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    if (!rec || !rec.blob) return null;
    const url = URL.createObjectURL(rec.blob);
    activeBlobUrls.set(id, url);
    return url;
  } catch {
    return null;
  }
}

export function localAudioMetaToTrack(meta: LocalAudioMeta, blobUrl?: string): MonochromeTrack {
  const qualityTier: AudioQualityTier =
    meta.formatLabel === 'FLAC' || meta.formatLabel === 'WAV' || meta.formatLabel === 'ALAC'
      ? 'ULTRA HD'
      : 'HD';
  return {
    id: meta.id,
    title: meta.title,
    artist: meta.artist,
    album: meta.album,
    coverGradient: 'from-slate-700 via-zinc-800 to-neutral-900',
    coverAccent: '#38bdf8',
    audioUrl: blobUrl || activeBlobUrls.get(meta.id),
    isFullLengthStream: true,
    isPreview: false,
    idSource: 'local',
    officialVerified: true,
    duration: meta.durationSec,
    format: meta.formatLabel,
    bitrate:
      meta.fileSize > 0 && meta.durationSec > 0
        ? `${Math.round((meta.fileSize * 8) / meta.durationSec / 1000)} kbps`
        : 'Local',
    qualityTier,
    genre: 'Local',
    year: new Date(meta.addedAt).getFullYear(),
    lyrics: [],
  };
}

export function formatFileSizeCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
