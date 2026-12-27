export const CURRENT_OS_VERSION = '6.3.1';
export const CURRENT_OS_BUILD = 631;
export const CURRENT_OS_CODENAME = 'GlassiumOS 6 U1 FIX 1';

export const LS_CLIENT_VERSION_KEY = 'glassium_os_client_version';
export const LS_CLIENT_BUILD_KEY = 'glassium_os_client_build';
export const LS_OTA_UPDATED_FLAG_KEY = 'glassium_ota_just_updated';

export interface RemoteVersionManifest {
  version: string;
  build: number;
  codename?: string;
  edition?: string;
  releasedAt?: string;
  releaseNotes?: string[];
  releaseNotesEn?: string[];
}

export interface OtaCheckResult {
  checkedAt: number;
  currentVersion: string;
  currentBuild: number;
  storedVersion: string | null;
  storedBuild: number | null;
  remote: RemoteVersionManifest | null;
  remoteHasUpdate: boolean;
  localHasUpgrade: boolean;
  updateAvailable: boolean;
  error?: string;
}

/**
 * Compare two semantic version strings (e.g. "5.5.0" vs "5.4.0").
 * Returns > 0 if a > b, < 0 if a < b, 0 if equal.
 */
export function compareSemver(a: string, b: string): number {
  const pa = String(a || '0.0.0')
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0')
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export function getStoredClientVersionInfo(): {
  storedVersion: string | null;
  storedBuild: number | null;
  hadLegacySession: boolean;
} {
  try {
    const storedVersion = localStorage.getItem(LS_CLIENT_VERSION_KEY);
    const rawBuild = localStorage.getItem(LS_CLIENT_BUILD_KEY);
    const storedBuild = rawBuild ? parseInt(rawBuild, 10) : null;
    const hadLegacySession = Boolean(
      localStorage.getItem('glassium_setup_completed') ||
        localStorage.getItem('glassium_os_settings_v5') ||
        localStorage.getItem('glassium_os_settings_v4')
    );
    return {
      storedVersion,
      storedBuild: Number.isFinite(storedBuild) ? storedBuild : null,
      hadLegacySession,
    };
  } catch {
    return { storedVersion: null, storedBuild: null, hadLegacySession: false };
  }
}

export function markClientVersionCurrent(version = CURRENT_OS_VERSION, build = CURRENT_OS_BUILD): void {
  try {
    localStorage.setItem(LS_CLIENT_VERSION_KEY, version);
    localStorage.setItem(LS_CLIENT_BUILD_KEY, String(build));
  } catch {
    // ignore storage quota errors
  }
}

export async function checkForOtaUpdate(): Promise<OtaCheckResult> {
  const { storedVersion, storedBuild, hadLegacySession } = getStoredClientVersionInfo();

  const localHasUpgrade =
    (Boolean(storedVersion) && compareSemver(CURRENT_OS_VERSION, storedVersion!) > 0) ||
    (storedBuild !== null && CURRENT_OS_BUILD > storedBuild) ||
    (hadLegacySession && !storedVersion);

  // On brand-new first launch (no legacy data and no stored version yet), record current client version
  if (!storedVersion && !hadLegacySession) {
    markClientVersionCurrent(CURRENT_OS_VERSION, CURRENT_OS_BUILD);
  }

  let remote: RemoteVersionManifest | null = null;
  let error: string | undefined;

  try {
    const base = typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : '/';
    const manifestUrl = `${base.endsWith('/') ? base : `${base}/`}version.json?t=${Date.now()}`;
    const res = await fetch(manifestUrl, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = (await res.json()) as Partial<RemoteVersionManifest>;
    if (data && typeof data.version === 'string') {
      remote = {
        version: data.version,
        build: typeof data.build === 'number' ? data.build : CURRENT_OS_BUILD,
        codename: data.codename,
        edition: data.edition,
        releasedAt: data.releasedAt,
        releaseNotes: Array.isArray(data.releaseNotes) ? data.releaseNotes : undefined,
        releaseNotesEn: Array.isArray(data.releaseNotesEn) ? data.releaseNotesEn : undefined,
      };
    }
  } catch (err) {
    error = err instanceof Error ? err.message : 'Failed to fetch version.json';
  }

  const remoteHasUpdate = Boolean(
    remote &&
      (compareSemver(remote.version, CURRENT_OS_VERSION) > 0 ||
        remote.build > CURRENT_OS_BUILD ||
        (storedVersion && compareSemver(remote.version, storedVersion) > 0) ||
        (storedBuild !== null && remote.build > storedBuild))
  );

  const updateAvailable = remoteHasUpdate || localHasUpgrade;

  const result: OtaCheckResult = {
    checkedAt: Date.now(),
    currentVersion: CURRENT_OS_VERSION,
    currentBuild: CURRENT_OS_BUILD,
    storedVersion,
    storedBuild,
    remote,
    remoteHasUpdate,
    localHasUpgrade,
    updateAvailable,
    error,
  };

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('glassium-ota-status', { detail: result }));
  }

  return result;
}

/**
 * Clears browser Cache Storage (Service Worker caches), triggers SW registration updates,
 * records the target version/build in localStorage, and reloads to apply the latest assets.
 */
export async function applyOtaUpdateAndReload(targetManifest?: RemoteVersionManifest | null): Promise<void> {
  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key).catch(() => false)));
    }
  } catch {
    // ignore cache deletion errors
  }

  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        regs.map(async (reg) => {
          try {
            if (reg.waiting) {
              reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            }
            await reg.update();
          } catch {
            // ignore SW update error
          }
        })
      );
    }
  } catch {
    // ignore SW registration lookup errors
  }

  const nextVersion = targetManifest?.version || CURRENT_OS_VERSION;
  const nextBuild = targetManifest?.build || CURRENT_OS_BUILD;
  markClientVersionCurrent(nextVersion, nextBuild);

  try {
    localStorage.setItem(LS_OTA_UPDATED_FLAG_KEY, 'true');
  } catch {
    // ignore
  }

  if (typeof window !== 'undefined') {
    window.location.reload();
  }
}
