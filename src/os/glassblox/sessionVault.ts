// -------------------------------------------------------------------------
// GlassBlox Encrypted Session Vault (Step 14-3)
// - NEVER stores plaintext .ROBLOSECURITY cookies in localStorage
// - NEVER sends cookies in URL query strings or logs cookie values
// - NEVER stores passwords or syncs vault data to Firestore
// - Default mode: 'memory' (ephemeral, cleared on reload/close)
// - Optional mode: 'encrypted-local' (AES-GCM 256-bit via Web Crypto with a
//   non-extractable CryptoKey stored in IndexedDB + random 12-byte IV)
// - Honest threat model: same-origin XSS can still invoke Web Crypto or read
//   decrypted memory; relay operator can technically inspect traffic passing
//   through /wisp/. Always surfaced explicitly in UI before login.
// -------------------------------------------------------------------------

import { purgeLegacyGlassbloxSessions } from '../pinSecurity';

export type SessionPersistMode = 'memory' | 'encrypted-local';

export const GLASSBLOX_ENC_VAULT_KEY = 'glassblox_enc_vault_v1';
const KEYSTORE_DB_NAME = 'glassium_glassblox_keystore_v1';
const KEYSTORE_STORE_NAME = 'keys';
const KEYSTORE_KEY_ID = 'aes-gcm-vault-key';

export interface EncryptedVaultEnvelope {
  v: 1;
  alg: 'AES-GCM';
  ivB64: string;
  ctB64: string;
  storedAt: number;
}

export interface SessionMetadata {
  exists: boolean;
  mode: SessionPersistMode | null;
  storedAt: number | null;
}

export const SESSION_SECURITY_NOTICES = {
  xssJa:
    'AES-GCM で暗号化保存しますが、同一オリジン上で XSS が発生した場合は復号 API やメモリ経由で値を読み取られる可能性があり、完全に安全にはできません。より安全に使う場合は「メモリのみ（再読み込みで消去）」を選択してください。',
  xssEn:
    'Sessions are encrypted with AES-GCM (non-extractable Web Crypto key). However, same-origin XSS could still invoke decryption APIs or read decrypted memory — client-side storage cannot be 100% immune. Prefer "Memory only" for highest safety.',
  proxyJa:
    'ログインや通信はプロキシ中継（/wisp/）を通過するため、バックエンド運営者は原理的にセッションへ到達できます。GlassiumOS はパスワードを一切保存せず、Firestore への同期やログ／URL 出力も行いません。',
  proxyEn:
    'Login traffic traverses the /wisp/ proxy relay, meaning the backend operator could technically inspect session cookies in transit. GlassiumOS never stores passwords, never logs cookies, never puts them in URLs, and never syncs them to Firestore.',
} as const;

let inMemoryCookie: string | null = null;
let inMemoryStoredAt: number | null = null;

function bytesToB64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function b64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function sanitizeCookieInput(raw: string): string | null {
  const trimmed = raw.trim().replace(/^\.ROBLOSECURITY=/i, '').trim();
  if (!trimmed || trimmed.length < 16 || trimmed.length > 4096) return null;
  if (/[\r\n\0]/.test(trimmed)) return null;
  return trimmed;
}

function isEnvelope(value: unknown): value is EncryptedVaultEnvelope {
  if (!value || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  return (
    o.v === 1 &&
    o.alg === 'AES-GCM' &&
    typeof o.ivB64 === 'string' &&
    typeof o.ctB64 === 'string' &&
    typeof o.storedAt === 'number'
  );
}

function openKeystoreDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(KEYSTORE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(KEYSTORE_STORE_NAME)) {
        db.createObjectStore(KEYSTORE_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open keystore'));
  });
}

async function getOrCreateVaultKey(): Promise<CryptoKey> {
  const db = await openKeystoreDb();
  try {
    const existing = await new Promise<CryptoKey | undefined>((resolve, reject) => {
      const tx = db.transaction(KEYSTORE_STORE_NAME, 'readonly');
      const req = tx.objectStore(KEYSTORE_STORE_NAME).get(KEYSTORE_KEY_ID);
      req.onsuccess = () => resolve(req.result as CryptoKey | undefined);
      req.onerror = () => reject(req.error);
    });
    if (existing) return existing;

    const freshKey = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false, // Non-extractable key
      ['encrypt', 'decrypt']
    );
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(KEYSTORE_STORE_NAME, 'readwrite');
      tx.objectStore(KEYSTORE_STORE_NAME).put(freshKey, KEYSTORE_KEY_ID);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return freshKey;
  } finally {
    db.close();
  }
}

async function deleteKeystoreDb(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  await new Promise<void>((resolve) => {
    try {
      const req = indexedDB.deleteDatabase(KEYSTORE_DB_NAME);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}

/** Pure encryption helper (also testable in Node Web Crypto environments) */
export async function encryptSessionWithKey(
  cookieValue: string,
  key: CryptoKey
): Promise<EncryptedVaultEnvelope> {
  const cleaned = sanitizeCookieInput(cookieValue);
  if (!cleaned) {
    throw new Error('Invalid session format.');
  }
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const plaintext = new TextEncoder().encode(cleaned);
  const ctBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    plaintext
  );
  return {
    v: 1,
    alg: 'AES-GCM',
    ivB64: bytesToB64(iv),
    ctB64: bytesToB64(new Uint8Array(ctBuf)),
    storedAt: Date.now(),
  };
}

/** Pure decryption helper (also testable in Node Web Crypto environments) */
export async function decryptSessionWithKey(
  envelope: EncryptedVaultEnvelope,
  key: CryptoKey
): Promise<string | null> {
  try {
    const iv = b64ToBytes(envelope.ivB64);
    const ct = b64ToBytes(envelope.ctB64);
    const ptBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ct as BufferSource
    );
    return sanitizeCookieInput(new TextDecoder().decode(ptBuf));
  } catch {
    return null;
  }
}

/**
 * Stores a .ROBLOSECURITY session value in memory (default) or encrypted local vault.
 * Never logs the value and never stores plaintext in localStorage.
 */
export async function storeRobloxSession(
  rawCookieValue: string,
  mode: SessionPersistMode = 'memory'
): Promise<{ ok: boolean; mode: SessionPersistMode; reason?: string }> {
  const cleaned = sanitizeCookieInput(rawCookieValue);
  if (!cleaned) {
    return { ok: false, mode, reason: 'Invalid session cookie format.' };
  }

  // Always purge legacy plaintext keys first
  purgeLegacyGlassbloxSessions();

  if (mode === 'memory') {
    inMemoryCookie = cleaned;
    inMemoryStoredAt = Date.now();
    try {
      localStorage.removeItem(GLASSBLOX_ENC_VAULT_KEY);
    } catch {
      // ignore
    }
    await deleteKeystoreDb();
    return { ok: true, mode: 'memory' };
  }

  try {
    if (typeof crypto === 'undefined' || !crypto.subtle) {
      return { ok: false, mode, reason: 'Web Crypto API unavailable.' };
    }
    const key = await getOrCreateVaultKey();
    const envelope = await encryptSessionWithKey(cleaned, key);
    localStorage.setItem(GLASSBLOX_ENC_VAULT_KEY, JSON.stringify(envelope));
    inMemoryCookie = cleaned;
    inMemoryStoredAt = envelope.storedAt;
    return { ok: true, mode: 'encrypted-local' };
  } catch (err) {
    return {
      ok: false,
      mode,
      reason: err instanceof Error ? err.message : 'Encryption failed.',
    };
  }
}

/** Checks whether a session exists without decrypting or revealing cookie text */
export function getRobloxSessionMetadata(): SessionMetadata {
  if (inMemoryCookie) {
    return {
      exists: true,
      mode: hasEncryptedEnvelopeInStorage() ? 'encrypted-local' : 'memory',
      storedAt: inMemoryStoredAt,
    };
  }
  const env = readEnvelopeFromStorage();
  if (env) {
    return {
      exists: true,
      mode: 'encrypted-local',
      storedAt: env.storedAt,
    };
  }
  return { exists: false, mode: null, storedAt: null };
}

function readEnvelopeFromStorage(): EncryptedVaultEnvelope | null {
  try {
    const raw = localStorage.getItem(GLASSBLOX_ENC_VAULT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isEnvelope(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function hasEncryptedEnvelopeInStorage(): boolean {
  return readEnvelopeFromStorage() !== null;
}

/** Loads decrypted session value on demand (never logs it) */
export async function loadRobloxSession(): Promise<string | null> {
  if (inMemoryCookie) return inMemoryCookie;
  const env = readEnvelopeFromStorage();
  if (!env) return null;
  try {
    const key = await getOrCreateVaultKey();
    const value = await decryptSessionWithKey(env, key);
    if (value) {
      inMemoryCookie = value;
      inMemoryStoredAt = env.storedAt;
      return value;
    }
    await purgeAllRobloxSessions();
    return null;
  } catch {
    return null;
  }
}

/**
 * Complete Logout / Purge:
 * - Wipes in-memory cookie ref
 * - Deletes encrypted localStorage envelope
 * - Deletes IndexedDB non-extractable CryptoKey database
 * - Runs Step 3 legacy plaintext session cleanup
 */
export async function purgeAllRobloxSessions(): Promise<void> {
  inMemoryCookie = null;
  inMemoryStoredAt = null;
  try {
    localStorage.removeItem(GLASSBLOX_ENC_VAULT_KEY);
  } catch {
    // ignore
  }
  try {
    sessionStorage.removeItem(GLASSBLOX_ENC_VAULT_KEY);
  } catch {
    // ignore
  }
  await deleteKeystoreDb();
  purgeLegacyGlassbloxSessions();
}
