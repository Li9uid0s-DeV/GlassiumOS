// Screen Wake Lock Manager for GlassiumOS
// Manages reference-counted wake lock reasons, HTTPS/Secure Context detection,
// automatic visibilitychange re-acquisition, and opt-in silent video fallback.

export type WakeLockReason = 'game' | 'video' | 'music-lyrics' | 'music' | 'user';

export type WakeLockMaxHoldMinutes = 0 | 30 | 60 | 120;

export interface WakeLockPolicy {
  /** Master switch for Screen Wake Lock */
  enabled: boolean;
  /** Keep screen awake during Glassium Game Hub gameplay (incl. Flash/Ruffle) */
  game: boolean;
  /** Keep screen awake during Entertainment cinema playback */
  video: boolean;
  /** Keep screen awake while Music fullscreen lyrics are open */
  musicLyrics: boolean;
  /** Keep screen awake during audio-only music playback (default OFF) */
  musicAudioOnly: boolean;
  /** Opt-in fallback using a tiny muted looping video for browsers lacking Wake Lock API (default OFF) */
  enableSilentVideoFallback: boolean;
  /** Max continuous hold cap in minutes (0 = Unlimited, 30, 60, 120) for battery protection */
  maxHoldMinutes: WakeLockMaxHoldMinutes;
}

export type WakeLockActiveMode = 'none' | 'native' | 'fallback-video';

export interface WakeLockRuntimeState {
  supported: boolean;
  secureContext: boolean;
  protocol: string;
  active: boolean;
  mode: WakeLockActiveMode;
  suspended: boolean;
  /** Timestamp when current continuous hold started, or null */
  holdStartedAt: number | null;
  /** True when the configured maxHoldMinutes cap auto-released the current hold */
  capReached: boolean;
  /** All currently held reasons (including those disabled by policy) */
  requestedReasons: WakeLockReason[];
  /** Currently held reasons enabled by policy */
  activeReasons: WakeLockReason[];
  /** Whether a user manual hold ('user') is currently active */
  manualHold: boolean;
  /** Most recent non-swallowed error/diagnostic message, or null */
  lastError: string | null;
  /** Machine-readable diagnostic code */
  diagnosticCode:
    | 'ok'
    | 'idle'
    | 'disabled'
    | 'suspended'
    | 'max-duration-reached'
    | 'insecure-context'
    | 'unsupported'
    | 'autoplay-blocked'
    | 'request-failed'
    | 'fallback-active';
  lastUpdatedAt: number;
  policy: WakeLockPolicy;
}

interface WakeLockSentinelLike {
  readonly released: boolean;
  release(): Promise<void>;
  addEventListener(type: 'release', listener: () => void): void;
  removeEventListener(type: 'release', listener: () => void): void;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request(type: 'screen'): Promise<WakeLockSentinelLike>;
  };
}

const STORAGE_KEY = 'glassium_wake_lock_policy_v1';

export const DEFAULT_WAKE_LOCK_POLICY: WakeLockPolicy = {
  enabled: true,
  game: true,
  video: true,
  musicLyrics: true,
  musicAudioOnly: false,
  enableSilentVideoFallback: false,
  maxHoldMinutes: 60,
};

function sanitizeMaxHoldMinutes(val: unknown): WakeLockMaxHoldMinutes {
  if (val === 0 || val === 30 || val === 60 || val === 120) return val;
  return DEFAULT_WAKE_LOCK_POLICY.maxHoldMinutes;
}

export function loadWakeLockPolicy(): WakeLockPolicy {
  if (typeof window === 'undefined') return { ...DEFAULT_WAKE_LOCK_POLICY };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_WAKE_LOCK_POLICY };
    const parsed = JSON.parse(raw) as Partial<WakeLockPolicy>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_WAKE_LOCK_POLICY.enabled,
      game: typeof parsed.game === 'boolean' ? parsed.game : DEFAULT_WAKE_LOCK_POLICY.game,
      video: typeof parsed.video === 'boolean' ? parsed.video : DEFAULT_WAKE_LOCK_POLICY.video,
      musicLyrics:
        typeof parsed.musicLyrics === 'boolean'
          ? parsed.musicLyrics
          : DEFAULT_WAKE_LOCK_POLICY.musicLyrics,
      musicAudioOnly:
        typeof parsed.musicAudioOnly === 'boolean'
          ? parsed.musicAudioOnly
          : DEFAULT_WAKE_LOCK_POLICY.musicAudioOnly,
      enableSilentVideoFallback:
        typeof parsed.enableSilentVideoFallback === 'boolean'
          ? parsed.enableSilentVideoFallback
          : DEFAULT_WAKE_LOCK_POLICY.enableSilentVideoFallback,
      maxHoldMinutes: sanitizeMaxHoldMinutes(parsed.maxHoldMinutes),
    };
  } catch {
    return { ...DEFAULT_WAKE_LOCK_POLICY };
  }
}

export function saveWakeLockPolicy(policy: WakeLockPolicy): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(policy));
  } catch {
    // ignore storage quota errors
  }
}

export function formatWakeLockReasonLabel(reason: WakeLockReason, isJa: boolean): string {
  switch (reason) {
    case 'game':
      return isJa ? 'ゲームプレイ' : 'Game Play';
    case 'video':
      return isJa ? '動画シネマ' : 'Video Cinema';
    case 'music-lyrics':
      return isJa ? '歌詞フルスクリーン' : 'Fullscreen Lyrics';
    case 'music':
      return isJa ? '音楽再生' : 'Music Playback';
    case 'user':
      return isJa ? '手動保持' : 'Manual Hold';
  }
}

type WakeLockListener = (state: WakeLockRuntimeState) => void;

class WakeLockManager {
  private static instance: WakeLockManager | null = null;

  private policy: WakeLockPolicy = loadWakeLockPolicy();
  private reasonCounts = new Map<WakeLockReason, number>();
  private listeners = new Set<WakeLockListener>();

  private nativeSentinel: WakeLockSentinelLike | null = null;
  private intentionalNativeRelease = false;

  // Opt-in silent video fallback resources
  private fallbackVideoEl: HTMLVideoElement | null = null;
  private fallbackStream: MediaStream | null = null;
  private fallbackActive = false;

  private suspended = false;
  private holdStartedAt: number | null = null;
  private capReached = false;
  private capTimerId: number | null = null;
  private lastError: string | null = null;
  private diagnosticCode: WakeLockRuntimeState['diagnosticCode'] = 'idle';
  private lastUpdatedAt = Date.now();
  private pendingGestureRetry = false;
  private syncInFlight = false;
  private syncQueued = false;
  private domListenersAttached = false;

  private cachedSnapshot: WakeLockRuntimeState | null = null;

  public static getInstance(): WakeLockManager {
    if (!WakeLockManager.instance) {
      WakeLockManager.instance = new WakeLockManager();
    }
    return WakeLockManager.instance;
  }

  private constructor() {
    this.attachDomListeners();
    this.refreshSnapshot();
  }

  private isSecureContextAvailable(): boolean {
    if (typeof window === 'undefined') return false;
    return Boolean(window.isSecureContext);
  }

  private isNativeApiSupported(): boolean {
    if (typeof navigator === 'undefined') return false;
    const nav = navigator as NavigatorWithWakeLock;
    return Boolean(nav.wakeLock && typeof nav.wakeLock.request === 'function');
  }

  private getProtocol(): string {
    if (typeof window === 'undefined') return '';
    return window.location?.protocol || '';
  }

  private isReasonAllowedByPolicy(reason: WakeLockReason): boolean {
    if (!this.policy.enabled) return false;
    switch (reason) {
      case 'game':
        return this.policy.game;
      case 'video':
        return this.policy.video;
      case 'music-lyrics':
        return this.policy.musicLyrics;
      case 'music':
        return this.policy.musicAudioOnly;
      case 'user':
        return true;
    }
  }

  private getRequestedReasons(): WakeLockReason[] {
    const out: WakeLockReason[] = [];
    for (const [reason, count] of this.reasonCounts.entries()) {
      if (count > 0) out.push(reason);
    }
    return out;
  }

  private getActiveReasons(): WakeLockReason[] {
    return this.getRequestedReasons().filter((r) => this.isReasonAllowedByPolicy(r));
  }

  private getActiveMode(): WakeLockActiveMode {
    if (this.nativeSentinel && !this.nativeSentinel.released) return 'native';
    if (this.fallbackActive && this.fallbackVideoEl && !this.fallbackVideoEl.paused) {
      return 'fallback-video';
    }
    return 'none';
  }

  private buildSnapshot(): WakeLockRuntimeState {
    const mode = this.getActiveMode();
    const requestedReasons = this.getRequestedReasons();
    const activeReasons = this.getActiveReasons();
    const supported = this.isNativeApiSupported();
    const secureContext = this.isSecureContextAvailable();

    let diagnosticCode = this.diagnosticCode;
    if (!this.policy.enabled) {
      diagnosticCode = 'disabled';
    } else if (this.suspended) {
      diagnosticCode = 'suspended';
    } else if (this.capReached) {
      diagnosticCode = 'max-duration-reached';
    } else if (mode === 'native') {
      diagnosticCode = 'ok';
    } else if (mode === 'fallback-video') {
      diagnosticCode = 'fallback-active';
    } else if (activeReasons.length === 0) {
      diagnosticCode = !secureContext ? 'insecure-context' : !supported ? 'unsupported' : 'idle';
    }

    return {
      supported,
      secureContext,
      protocol: this.getProtocol(),
      active: mode !== 'none',
      mode,
      suspended: this.suspended,
      holdStartedAt: this.holdStartedAt,
      capReached: this.capReached,
      requestedReasons,
      activeReasons,
      manualHold: (this.reasonCounts.get('user') ?? 0) > 0,
      lastError: this.lastError,
      diagnosticCode,
      lastUpdatedAt: this.lastUpdatedAt,
      policy: { ...this.policy },
    };
  }

  private refreshSnapshot(): void {
    this.lastUpdatedAt = Date.now();
    this.cachedSnapshot = this.buildSnapshot();
    for (const listener of this.listeners) {
      try {
        listener(this.cachedSnapshot);
      } catch {
        // isolate subscriber errors
      }
    }
  }

  private handleVisibilityChange = (): void => {
    if (typeof document === 'undefined') return;
    if (document.visibilityState === 'visible') {
      void this.sync();
    } else {
      // Browser auto-releases native sentinel when backgrounded; reflect state cleanly
      if (this.nativeSentinel?.released) {
        this.nativeSentinel = null;
        this.refreshSnapshot();
      }
    }
  };

  private handleUserGestureRecovery = (): void => {
    if (!this.pendingGestureRetry) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    this.pendingGestureRetry = false;
    void this.sync();
  };

  private handleSentinelRelease = (): void => {
    const wasIntentional = this.intentionalNativeRelease;
    this.intentionalNativeRelease = false;
    this.nativeSentinel = null;
    if (!wasIntentional && typeof document !== 'undefined' && document.visibilityState === 'visible') {
      // OS or browser revoked wake lock (e.g., low battery or window switch).
      // Mark state honestly and allow recovery on next visibility/gesture without tight loop.
      const stillNeedsHold = !this.suspended && this.getActiveReasons().length > 0;
      if (stillNeedsHold) {
        this.pendingGestureRetry = true;
      }
    }
    this.refreshSnapshot();
  };

  private attachDomListeners(): void {
    if (this.domListenersAttached || typeof document === 'undefined' || typeof window === 'undefined') {
      return;
    }
    this.domListenersAttached = true;
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('pointerdown', this.handleUserGestureRecovery, { passive: true });
    window.addEventListener('keydown', this.handleUserGestureRecovery, { passive: true });
  }

  public getState(): WakeLockRuntimeState {
    if (!this.cachedSnapshot) {
      this.cachedSnapshot = this.buildSnapshot();
    }
    return this.cachedSnapshot;
  }

  public subscribe(listener: WakeLockListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private clearCapTimer(): void {
    if (this.capTimerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.capTimerId);
    }
    this.capTimerId = null;
  }

  private scheduleCapTimerIfNeeded(): void {
    this.clearCapTimer();
    if (typeof window === 'undefined') return;
    const capMin = this.policy.maxHoldMinutes;
    if (!capMin || capMin <= 0) return;
    const mode = this.getActiveMode();
    if (mode === 'none') return;

    if (this.holdStartedAt === null) {
      this.holdStartedAt = Date.now();
    }
    const elapsedMs = Date.now() - this.holdStartedAt;
    const remainingMs = Math.max(0, capMin * 60 * 1000 - elapsedMs);
    this.capTimerId = window.setTimeout(() => {
      this.capTimerId = null;
      void this.handleMaxHoldCapReached();
    }, remainingMs);
  }

  private async handleMaxHoldCapReached(): Promise<void> {
    if (this.getActiveReasons().length === 0) return;
    this.capReached = true;
    this.holdStartedAt = null;
    this.clearCapTimer();
    this.pendingGestureRetry = false;
    await this.releaseNativeSentinel();
    this.stopFallbackVideo();
    this.diagnosticCode = 'max-duration-reached';
    this.lastError = `Battery safeguard: Screen Wake Lock auto-released after ${this.policy.maxHoldMinutes} min continuous hold. Click Retry/Extend to resume.`;
    this.refreshSnapshot();
  }

  public acquire(reason: WakeLockReason): void {
    const prev = this.reasonCounts.get(reason) ?? 0;
    this.reasonCounts.set(reason, prev + 1);
    // A brand-new hold session clears any previous cap expiration
    if (prev === 0 && this.capReached) {
      this.capReached = false;
      this.holdStartedAt = null;
      this.lastError = null;
    }
    this.refreshSnapshot();
    void this.sync();
  }

  public release(reason: WakeLockReason): void {
    const prev = this.reasonCounts.get(reason) ?? 0;
    if (prev <= 1) {
      this.reasonCounts.delete(reason);
    } else {
      this.reasonCounts.set(reason, prev - 1);
    }
    if (this.getActiveReasons().length === 0) {
      this.capReached = false;
      this.holdStartedAt = null;
      this.clearCapTimer();
    }
    this.refreshSnapshot();
    void this.sync();
  }

  public setManualHold(hold: boolean): void {
    if (hold) {
      if (!this.policy.enabled) {
        this.policy = { ...this.policy, enabled: true };
        saveWakeLockPolicy(this.policy);
      }
      this.capReached = false;
      this.holdStartedAt = null;
      this.lastError = null;
      this.reasonCounts.set('user', 1);
    } else {
      this.reasonCounts.delete('user');
    }
    this.refreshSnapshot();
    void this.sync();
  }

  public setPolicy(patch: Partial<WakeLockPolicy>): WakeLockPolicy {
    const nextPolicy: WakeLockPolicy = {
      ...this.policy,
      ...patch,
      maxHoldMinutes:
        patch.maxHoldMinutes !== undefined
          ? sanitizeMaxHoldMinutes(patch.maxHoldMinutes)
          : this.policy.maxHoldMinutes,
    };
    const capChanged = nextPolicy.maxHoldMinutes !== this.policy.maxHoldMinutes;
    this.policy = nextPolicy;
    saveWakeLockPolicy(this.policy);
    if (!this.policy.enableSilentVideoFallback && this.fallbackActive) {
      this.stopFallbackVideo();
    }
    if (capChanged) {
      // Reset cap timer cleanly whenever user changes the max hold duration
      this.capReached = false;
      if (this.diagnosticCode === 'max-duration-reached') {
        this.lastError = null;
      }
      if (this.getActiveMode() !== 'none') {
        this.holdStartedAt = Date.now();
        this.scheduleCapTimerIfNeeded();
      } else {
        this.clearCapTimer();
      }
    }
    this.refreshSnapshot();
    void this.sync();
    return { ...this.policy };
  }

  public setSuspended(suspended: boolean): void {
    if (this.suspended === suspended) return;
    this.suspended = suspended;
    if (suspended) {
      this.clearCapTimer();
    }
    this.refreshSnapshot();
    void this.sync();
  }

  public async retryAcquire(): Promise<void> {
    this.lastError = null;
    this.capReached = false;
    this.holdStartedAt = null;
    this.pendingGestureRetry = false;
    await this.sync();
  }

  private async releaseNativeSentinel(): Promise<void> {
    const sentinel = this.nativeSentinel;
    if (!sentinel) return;
    this.nativeSentinel = null;
    try {
      sentinel.removeEventListener('release', this.handleSentinelRelease);
    } catch {
      // ignore
    }
    if (!sentinel.released) {
      this.intentionalNativeRelease = true;
      try {
        await sentinel.release();
      } catch {
        this.intentionalNativeRelease = false;
      }
    }
  }

  private stopFallbackVideo(): void {
    this.fallbackActive = false;
    if (this.fallbackVideoEl) {
      try {
        this.fallbackVideoEl.pause();
        this.fallbackVideoEl.srcObject = null;
        this.fallbackVideoEl.removeAttribute('src');
        this.fallbackVideoEl.remove();
      } catch {
        // ignore cleanup errors
      }
      this.fallbackVideoEl = null;
    }
    if (this.fallbackStream) {
      try {
        for (const track of this.fallbackStream.getTracks()) {
          track.stop();
        }
      } catch {
        // ignore
      }
      this.fallbackStream = null;
    }
  }

  private async startFallbackVideo(): Promise<boolean> {
    if (typeof document === 'undefined') return false;
    if (this.fallbackActive && this.fallbackVideoEl && !this.fallbackVideoEl.paused) {
      return true;
    }
    this.stopFallbackVideo();

    try {
      const canvas = document.createElement('canvas');
      canvas.width = 2;
      canvas.height = 2;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, 2, 2);
      }

      const captureFn = (canvas as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream })
        .captureStream;
      if (typeof captureFn !== 'function') {
        this.lastError =
          'Fallback unavailable: HTMLCanvasElement.captureStream() is not supported by this browser.';
        this.diagnosticCode = 'unsupported';
        return false;
      }

      const stream = captureFn.call(canvas, 1);
      const video = document.createElement('video');
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('muted', '');
      video.setAttribute('aria-hidden', 'true');
      video.tabIndex = -1;
      video.style.position = 'fixed';
      video.style.width = '1px';
      video.style.height = '1px';
      video.style.opacity = '0.001';
      video.style.pointerEvents = 'none';
      video.style.bottom = '0';
      video.style.right = '0';
      video.style.zIndex = '-1';
      video.srcObject = stream;

      document.body.appendChild(video);
      this.fallbackVideoEl = video;
      this.fallbackStream = stream;

      await video.play();
      this.fallbackActive = true;
      this.pendingGestureRetry = false;
      this.diagnosticCode = 'fallback-active';
      return true;
    } catch (err) {
      this.stopFallbackVideo();
      const name = err instanceof Error ? err.name : 'Error';
      const msg = err instanceof Error ? err.message : String(err);
      if (name === 'NotAllowedError') {
        this.pendingGestureRetry = true;
        this.diagnosticCode = 'autoplay-blocked';
        this.lastError = `Silent video fallback blocked by autoplay policy (${name}: ${msg}). Interact with the page or click Retry.`;
      } else {
        this.diagnosticCode = 'request-failed';
        this.lastError = `Silent video fallback failed (${name}: ${msg}).`;
      }
      return false;
    }
  }

  private async sync(): Promise<void> {
    if (this.syncInFlight) {
      this.syncQueued = true;
      return;
    }
    this.syncInFlight = true;
    try {
      await this.performSync();
    } finally {
      this.syncInFlight = false;
      if (this.syncQueued) {
        this.syncQueued = false;
        void this.sync();
      }
    }
  }

  private async performSync(): Promise<void> {
    const activeReasons = this.getActiveReasons();
    const shouldHold =
      !this.suspended && !this.capReached && this.policy.enabled && activeReasons.length > 0;

    if (!shouldHold) {
      this.pendingGestureRetry = false;
      this.clearCapTimer();
      await this.releaseNativeSentinel();
      this.stopFallbackVideo();
      if (activeReasons.length === 0) {
        this.holdStartedAt = null;
        this.capReached = false;
      }
      // Keep non-error state clean when idle
      if (!this.policy.enabled) {
        this.diagnosticCode = 'disabled';
        this.lastError = null;
      } else if (this.suspended) {
        this.diagnosticCode = 'suspended';
      } else if (this.capReached) {
        this.diagnosticCode = 'max-duration-reached';
      } else {
        this.diagnosticCode = 'idle';
        if (this.isSecureContextAvailable() && this.isNativeApiSupported()) {
          this.lastError = null;
        }
      }
      this.refreshSnapshot();
      return;
    }

    // Do not attempt to acquire while document is hidden (visibilitychange will re-trigger when visible)
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      this.refreshSnapshot();
      return;
    }

    // Already holding native sentinel
    if (this.nativeSentinel && !this.nativeSentinel.released) {
      this.lastError = null;
      this.diagnosticCode = 'ok';
      this.scheduleCapTimerIfNeeded();
      this.refreshSnapshot();
      return;
    }

    const secureContext = this.isSecureContextAvailable();
    const supported = this.isNativeApiSupported();

    // 1. Try native Screen Wake Lock API when available in a Secure Context
    if (secureContext && supported) {
      try {
        const nav = navigator as NavigatorWithWakeLock;
        const sentinel = await nav.wakeLock!.request('screen');
        // Verify we still need the lock after awaiting
        const stillNeeded =
          !this.suspended &&
          !this.capReached &&
          this.policy.enabled &&
          this.getActiveReasons().length > 0;
        if (!stillNeeded) {
          try {
            await sentinel.release();
          } catch {
            // ignore
          }
          this.refreshSnapshot();
          return;
        }
        this.stopFallbackVideo();
        this.intentionalNativeRelease = false;
        sentinel.addEventListener('release', this.handleSentinelRelease);
        this.nativeSentinel = sentinel;
        if (this.holdStartedAt === null) {
          this.holdStartedAt = Date.now();
        }
        this.lastError = null;
        this.diagnosticCode = 'ok';
        this.pendingGestureRetry = false;
        this.scheduleCapTimerIfNeeded();
        this.refreshSnapshot();
        return;
      } catch (err) {
        const name = err instanceof Error ? err.name : 'Error';
        const msg = err instanceof Error ? err.message : String(err);
        this.lastError = `navigator.wakeLock.request('screen') failed (${name}: ${msg})`;
        this.diagnosticCode = name === 'NotAllowedError' ? 'autoplay-blocked' : 'request-failed';
        if (name === 'NotAllowedError') {
          this.pendingGestureRetry = true;
        }
        // Only try fallback if explicitly opted in
        if (this.policy.enableSilentVideoFallback) {
          const started = await this.startFallbackVideo();
          if (started) {
            if (this.holdStartedAt === null) this.holdStartedAt = Date.now();
            this.scheduleCapTimerIfNeeded();
          }
        }
        this.refreshSnapshot();
        return;
      }
    }

    // 2. Native API unavailable or non-secure context (HTTP)
    if (!secureContext) {
      this.lastError = `Insecure context (${this.getProtocol() || 'non-HTTPS'}): Screen Wake Lock API requires HTTPS (e.g., GitHub Pages "Enforce HTTPS").`;
      this.diagnosticCode = 'insecure-context';
    } else {
      this.lastError =
        'Screen Wake Lock API (navigator.wakeLock) is not supported by this browser.';
      this.diagnosticCode = 'unsupported';
    }

    // 3. Opt-in silent video fallback (strictly OFF by default)
    if (this.policy.enableSilentVideoFallback) {
      const started = await this.startFallbackVideo();
      if (started) {
        if (this.holdStartedAt === null) this.holdStartedAt = Date.now();
        this.scheduleCapTimerIfNeeded();
      }
    } else {
      this.stopFallbackVideo();
    }

    this.refreshSnapshot();
  }
}

export const wakeLockManager = WakeLockManager.getInstance();
