// -------------------------------------------------------------------------
// Glassium Connect — Spotify Connect-Style Multi-Device Audio Sync Service
// Combines real-time WebSocket (/ws/connect) for cross-device Account/Wi-Fi
// discovery with BroadcastChannel('glassium-audio-connect') for same-browser tabs.
// -------------------------------------------------------------------------

import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebaseService';
import { getBackendWsBaseUrl, hasIntegratedLocalServer } from './backendConfig';
import type { MonochromeTrack } from './proxyService';

export type ConnectDeviceType = 'desktop' | 'mobile' | 'tablet' | 'tv';
export type ConnectRelation = 'account' | 'wifi' | 'tab';

export interface ConnectDevice {
  deviceId: string;
  deviceName: string;
  deviceType: ConnectDeviceType;
  relation: ConnectRelation;
  isSelf: boolean;
  isPlaying: boolean;
  track: MonochromeTrack | null;
  currentTime: number;
  duration: number;
  volume: number;
  updatedAt: number;
}

export interface ConnectTransferPayload {
  msgId?: string;
  track: MonochromeTrack | null;
  currentTime: number;
  isPlaying: boolean;
  priorityQueue?: MonochromeTrack[];
  upNextQueue?: MonochromeTrack[];
  volume?: number;
  fromDeviceId?: string;
  fromDeviceName?: string;
}

export interface ConnectRemoteCommand {
  msgId?: string;
  action:
    | 'play'
    | 'pause'
    | 'toggle-play'
    | 'next'
    | 'prev'
    | 'seek'
    | 'set-volume'
    | 'load-track'
    | 'transfer-ack';
  value?: number;
  track?: MonochromeTrack;
  ok?: boolean;
  error?: string;
  fromDeviceId?: string;
  fromDeviceName?: string;
}

export interface LocalAudioOutputDevice {
  deviceId: string;
  label: string;
  isDefault: boolean;
  isBluetooth: boolean;
}

export interface GlassiumConnectSnapshot {
  connected: boolean;
  transport: 'ws' | 'broadcast' | 'hybrid';
  localDeviceId: string;
  localDeviceName: string;
  localDeviceType: ConnectDeviceType;
  accountUid: string | null;
  accountEmail: string | null;
  devices: ConnectDevice[];
  remoteTargetDeviceId: string | null;
  remoteTargetDevice: ConnectDevice | null;
  lastEventMessage: string | null;
}

const DEVICE_NAME_KEY = 'glassium_connect_device_name_v1';
const SESSION_DEVICE_ID_KEY = 'glassium_connect_tab_device_id_v1';
const BROADCAST_CHANNEL_NAME = 'glassium-audio-connect';

function detectDeviceType(): ConnectDeviceType {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent.toLowerCase();
  if (/smart-tv|smarttv|googletv|appletv|tizen|webos|tv/.test(ua)) return 'tv';
  if (/ipad|tablet/.test(ua)) return 'tablet';
  if (/iphone|android.*mobile|mobile/.test(ua)) return 'mobile';
  return 'desktop';
}

function detectDefaultDeviceName(): string {
  if (typeof navigator === 'undefined') return 'GlassiumOS Desktop';
  const ua = navigator.userAgent;
  if (/CrOS/i.test(ua)) return 'Chromebook · GlassiumOS';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac · GlassiumOS';
  if (/Windows/i.test(ua)) return 'Windows PC · GlassiumOS';
  if (/iPhone/i.test(ua)) return 'iPhone · GlassiumOS';
  if (/iPad/i.test(ua)) return 'iPad · GlassiumOS';
  if (/Android/i.test(ua)) return 'Android · GlassiumOS';
  if (/Linux/i.test(ua)) return 'Linux · GlassiumOS';
  return 'GlassiumOS Web Player';
}

function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'dev-ssr';
  try {
    const existing = sessionStorage.getItem(SESSION_DEVICE_ID_KEY);
    if (existing) return existing;
    const id = `gls-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem(SESSION_DEVICE_ID_KEY, id);
    return id;
  } catch {
    return `gls-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function loadSavedDeviceName(): string {
  if (typeof window === 'undefined') return 'GlassiumOS Web Player';
  try {
    const saved = localStorage.getItem(DEVICE_NAME_KEY);
    if (saved && saved.trim()) return saved.trim().slice(0, 64);
  } catch {
    // ignore
  }
  return detectDefaultDeviceName();
}

function saveDeviceName(name: string): void {
  try {
    localStorage.setItem(DEVICE_NAME_KEY, name.trim().slice(0, 64));
  } catch {
    // ignore
  }
}

type SnapshotListener = (snapshot: GlassiumConnectSnapshot) => void;
type TransferListener = (payload: ConnectTransferPayload) => void;
type RemoteCommandListener = (command: ConnectRemoteCommand) => void;

class GlassiumConnectService {
  private static instance: GlassiumConnectService | null = null;

  private localDeviceId: string;
  private localDeviceName: string;
  private localDeviceType: ConnectDeviceType;
  private accountUid: string | null = null;
  private accountEmail: string | null = null;

  private ws: WebSocket | null = null;
  private wsConnected = false;
  private wsReconnectTimer: number | null = null;
  private wsPingTimer: number | null = null;
  private wsReconnectAttempt = 0;
  private wsUrls: string[] = [];
  private wsUrlIndex = 0;

  private bc: BroadcastChannel | null = null;
  private bcHeartbeatTimer: number | null = null;
  private tabPeers = new Map<string, ConnectDevice>();
  private wsDevices: ConnectDevice[] = [];

  private localPlaybackState: {
    isPlaying: boolean;
    track: MonochromeTrack | null;
    currentTime: number;
    duration: number;
    volume: number;
  } = {
    isPlaying: false,
    track: null,
    currentTime: 0,
    duration: 0,
    volume: 0.85,
  };

  private remoteTargetDeviceId: string | null = null;
  private lastEventMessage: string | null = null;
  private started = false;
  private authUnsub: (() => void) | null = null;

  private listeners = new Set<SnapshotListener>();
  private transferListeners = new Set<TransferListener>();
  private commandListeners = new Set<RemoteCommandListener>();

  // Message deduplication (prevents double execution when WS & BroadcastChannel both deliver)
  private msgSeq = 0;
  private seenMsgIds = new Set<string>();
  private pendingTransferAcks = new Map<
    string,
    {
      resolve: (res: { acknowledged: boolean; reason?: string }) => void;
      timer: number;
    }
  >();
  private pendingTransferForApp: ConnectTransferPayload | null = null;

  private createMsgId(): string {
    this.msgSeq += 1;
    return `${this.localDeviceId}-${Date.now().toString(36)}-${this.msgSeq}`;
  }

  private markSeenMsgId(msgId?: string): boolean {
    if (!msgId) return false;
    if (this.seenMsgIds.has(msgId)) return true;
    this.seenMsgIds.add(msgId);
    if (this.seenMsgIds.size > 200) {
      const oldest = this.seenMsgIds.values().next().value;
      if (oldest) this.seenMsgIds.delete(oldest);
    }
    return false;
  }

  private handleIncomingTransfer(payload: ConnectTransferPayload, fromId?: string, fromName?: string): void {
    if (this.markSeenMsgId(payload.msgId)) return;
    payload.fromDeviceId = fromId || payload.fromDeviceId;
    payload.fromDeviceName = fromName || payload.fromDeviceName;
    this.remoteTargetDeviceId = null;
    this.lastEventMessage = payload.fromDeviceName
      ? `${payload.fromDeviceName} から再生を引き継ぎました`
      : 'Transferred playback to this device';
    this.transferListeners.forEach((cb) => cb(payload));
    this.emitSnapshot();
  }

  private handleIncomingRemoteCommand(cmd: ConnectRemoteCommand, fromId?: string, fromName?: string): void {
    if (cmd.action === 'transfer-ack') {
      const ackId = cmd.msgId;
      if (ackId && this.pendingTransferAcks.has(ackId)) {
        const entry = this.pendingTransferAcks.get(ackId)!;
        this.pendingTransferAcks.delete(ackId);
        if (typeof window !== 'undefined') window.clearTimeout(entry.timer);
        entry.resolve({
          acknowledged: cmd.ok !== false,
          reason: cmd.error,
        });
      }
      return;
    }
    if (this.markSeenMsgId(cmd.msgId)) return;
    cmd.fromDeviceId = fromId || cmd.fromDeviceId;
    cmd.fromDeviceName = fromName || cmd.fromDeviceName;
    this.commandListeners.forEach((cb) => cb(cmd));
  }

  public setPendingTransfer(payload: ConnectTransferPayload | null): void {
    this.pendingTransferForApp = payload;
  }

  public consumePendingTransfer(): ConnectTransferPayload | null {
    const p = this.pendingTransferForApp;
    this.pendingTransferForApp = null;
    return p;
  }

  private constructor() {
    this.localDeviceId = getOrCreateDeviceId();
    this.localDeviceName = loadSavedDeviceName();
    this.localDeviceType = detectDeviceType();
  }

  public static getInstance(): GlassiumConnectService {
    if (!GlassiumConnectService.instance) {
      GlassiumConnectService.instance = new GlassiumConnectService();
    }
    return GlassiumConnectService.instance;
  }

  public start(): void {
    if (this.started || typeof window === 'undefined') return;
    this.started = true;

    // 1. Observe Firebase Authentication for cross-network Glassium Account grouping
    try {
      this.accountUid = auth.currentUser?.uid || null;
      this.accountEmail = auth.currentUser?.email || null;
      this.authUnsub = onAuthStateChanged(auth, (user) => {
        const nextUid = user?.uid || null;
        const nextEmail = user?.email || null;
        if (nextUid !== this.accountUid || nextEmail !== this.accountEmail) {
          this.accountUid = nextUid;
          this.accountEmail = nextEmail;
          this.sendRegister();
          this.emitSnapshot();
        }
      });
    } catch {
      // ignore if auth unavailable
    }

    // 2. Initialize BroadcastChannel for instant same-browser multi-tab discovery & handoff
    this.initBroadcastChannel();

    // 3. Initialize WebSocket (/ws/connect) for cross-device Account & Same Wi-Fi sync
    this.buildWsCandidateUrls();
    this.connectWebSocket();

    this.emitSnapshot();
  }

  public stop(): void {
    if (!this.started) return;
    this.started = false;
    if (this.authUnsub) {
      this.authUnsub();
      this.authUnsub = null;
    }
    if (this.wsReconnectTimer) {
      window.clearTimeout(this.wsReconnectTimer);
      this.wsReconnectTimer = null;
    }
    if (this.wsPingTimer) {
      window.clearInterval(this.wsPingTimer);
      this.wsPingTimer = null;
    }
    if (this.bcHeartbeatTimer) {
      window.clearInterval(this.bcHeartbeatTimer);
      this.bcHeartbeatTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    if (this.bc) {
      try {
        this.bc.postMessage({ type: 'peer_leave', deviceId: this.localDeviceId });
        this.bc.close();
      } catch {
        // ignore
      }
      this.bc = null;
    }
    this.wsConnected = false;
  }

  private buildWsCandidateUrls(): void {
    const candidates: string[] = [];
    const isAiStudioPreview =
      typeof window !== 'undefined' && /^ais-(dev|pre)-.*\.run\.app$/i.test(window.location.hostname);
    if (typeof window !== 'undefined' && hasIntegratedLocalServer() && !isAiStudioPreview) {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      candidates.push(`${proto}//${window.location.host}/ws/connect`);
    }
    const remoteBase = getBackendWsBaseUrl();
    if (remoteBase && /^wss?:\/\//i.test(remoteBase)) {
      const remoteUrl = `${remoteBase.replace(/\/+$/, '')}/ws/connect`;
      if (!candidates.includes(remoteUrl)) {
        candidates.push(remoteUrl);
      }
    }
    this.wsUrls = candidates;
    this.wsUrlIndex = 0;
  }

  private connectWebSocket(): void {
    if (!this.started || typeof window === 'undefined' || this.wsUrls.length === 0) return;
    const url = this.wsUrls[this.wsUrlIndex % this.wsUrls.length];
    try {
      const socket = new WebSocket(url);
      this.ws = socket;

      socket.onopen = () => {
        if (this.ws !== socket) return;
        this.wsConnected = true;
        this.wsReconnectAttempt = 0;
        this.sendRegister();
        if (this.wsPingTimer) window.clearInterval(this.wsPingTimer);
        this.wsPingTimer = window.setInterval(() => {
          if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            try {
              this.ws.send(JSON.stringify({ type: 'ping' }));
            } catch {
              // ignore
            }
          }
        }, 25000);
        this.emitSnapshot();
      };

      socket.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data || '{}')) as Record<string, unknown>;
          const type = String(msg.type || '');
          if (type === 'devices_update' && Array.isArray(msg.devices)) {
            this.wsDevices = (msg.devices as ConnectDevice[]).map((d) => ({
              ...d,
              isSelf: d.deviceId === this.localDeviceId,
            }));
            this.reconcileRemoteTarget();
            this.emitSnapshot();
          } else if (type === 'transfer_playback' && msg.payload) {
            const payload = msg.payload as ConnectTransferPayload;
            this.handleIncomingTransfer(
              payload,
              typeof msg.fromDeviceId === 'string' ? msg.fromDeviceId : undefined,
              typeof msg.fromDeviceName === 'string' ? msg.fromDeviceName : undefined
            );
          } else if (type === 'remote_command' && msg.command) {
            const cmd = msg.command as ConnectRemoteCommand;
            this.handleIncomingRemoteCommand(
              cmd,
              typeof msg.fromDeviceId === 'string' ? msg.fromDeviceId : undefined,
              typeof msg.fromDeviceName === 'string' ? msg.fromDeviceName : undefined
            );
          }
        } catch {
          // ignore malformed frames
        }
      };

      socket.onclose = () => {
        if (this.ws !== socket) return;
        this.wsConnected = false;
        this.ws = null;
        if (this.wsPingTimer) {
          window.clearInterval(this.wsPingTimer);
          this.wsPingTimer = null;
        }
        this.emitSnapshot();
        if (this.started && this.wsReconnectAttempt < 4) {
          this.wsReconnectAttempt += 1;
          if (this.wsUrls.length > 1) {
            this.wsUrlIndex = (this.wsUrlIndex + 1) % this.wsUrls.length;
          }
          const delay = Math.min(30000, 3000 * Math.pow(2, Math.min(this.wsReconnectAttempt, 5)));
          this.wsReconnectTimer = window.setTimeout(() => this.connectWebSocket(), delay);
        }
      };

      socket.onerror = () => {
        try {
          socket.close();
        } catch {
          // ignore
        }
      };
    } catch {
      this.wsConnected = false;
    }
  }

  private initBroadcastChannel(): void {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    try {
      this.bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      this.bc.onmessage = (evt: MessageEvent) => {
        const msg = evt.data as Record<string, unknown> | null;
        if (!msg || typeof msg !== 'object') return;
        const type = String(msg.type || '');
        const fromId = String(msg.deviceId || msg.fromDeviceId || '');
        if (!fromId || fromId === this.localDeviceId) return;

        if (type === 'peer_announce' || type === 'peer_state') {
          this.tabPeers.set(fromId, {
            deviceId: fromId,
            deviceName: String(msg.deviceName || 'GlassiumOS Tab'),
            deviceType: (msg.deviceType as ConnectDeviceType) || 'desktop',
            relation: 'tab',
            isSelf: false,
            isPlaying: Boolean(msg.isPlaying),
            track: (msg.track as MonochromeTrack | null) || null,
            currentTime: Number(msg.currentTime || 0),
            duration: Number(msg.duration || 0),
            volume: Number(msg.volume ?? 0.85),
            updatedAt: Date.now(),
          });
          if (type === 'peer_announce') {
            this.postBroadcastState('peer_state');
          }
          this.emitSnapshot();
        } else if (type === 'peer_leave') {
          this.tabPeers.delete(fromId);
          this.reconcileRemoteTarget();
          this.emitSnapshot();
        } else if (type === 'transfer_playback' && msg.targetDeviceId === this.localDeviceId && msg.payload) {
          const payload = msg.payload as ConnectTransferPayload;
          this.handleIncomingTransfer(
            payload,
            fromId,
            typeof msg.fromDeviceName === 'string' ? msg.fromDeviceName : undefined
          );
        } else if (type === 'remote_command' && msg.targetDeviceId === this.localDeviceId && msg.command) {
          const cmd = msg.command as ConnectRemoteCommand;
          this.handleIncomingRemoteCommand(
            cmd,
            fromId,
            typeof msg.fromDeviceName === 'string' ? msg.fromDeviceName : undefined
          );
        }
      };

      this.postBroadcastState('peer_announce');
      this.bcHeartbeatTimer = window.setInterval(() => {
        this.postBroadcastState('peer_state');
        const cutoff = Date.now() - 18000;
        let pruned = false;
        for (const [id, peer] of this.tabPeers.entries()) {
          if (peer.updatedAt < cutoff) {
            this.tabPeers.delete(id);
            pruned = true;
          }
        }
        if (pruned) {
          this.reconcileRemoteTarget();
          this.emitSnapshot();
        }
      }, 5000);

      window.addEventListener('beforeunload', () => {
        try {
          this.bc?.postMessage({ type: 'peer_leave', deviceId: this.localDeviceId });
        } catch {
          // ignore
        }
      });
    } catch {
      this.bc = null;
    }
  }

  private postBroadcastState(type: 'peer_announce' | 'peer_state'): void {
    if (!this.bc) return;
    try {
      this.bc.postMessage({
        type,
        deviceId: this.localDeviceId,
        deviceName: this.localDeviceName,
        deviceType: this.localDeviceType,
        ...this.localPlaybackState,
      });
    } catch {
      // ignore
    }
  }

  private sendRegister(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(
        JSON.stringify({
          type: 'register',
          deviceId: this.localDeviceId,
          deviceName: this.localDeviceName,
          deviceType: this.localDeviceType,
          userId: this.accountUid,
          ...this.localPlaybackState,
        })
      );
    } catch {
      // ignore
    }
  }

  private reconcileRemoteTarget(): void {
    if (!this.remoteTargetDeviceId) return;
    const merged = this.getMergedDevices();
    if (!merged.some((d) => d.deviceId === this.remoteTargetDeviceId && !d.isSelf)) {
      this.remoteTargetDeviceId = null;
    }
  }

  private getMergedDevices(): ConnectDevice[] {
    const byId = new Map<string, ConnectDevice>();
    const selfDevice: ConnectDevice = {
      deviceId: this.localDeviceId,
      deviceName: this.localDeviceName,
      deviceType: this.localDeviceType,
      relation: this.accountUid ? 'account' : 'wifi',
      isSelf: true,
      ...this.localPlaybackState,
      updatedAt: Date.now(),
    };
    byId.set(selfDevice.deviceId, selfDevice);

    for (const d of this.wsDevices) {
      if (d.deviceId === this.localDeviceId) continue;
      byId.set(d.deviceId, d);
    }
    for (const d of this.tabPeers.values()) {
      if (d.deviceId === this.localDeviceId) continue;
      if (!byId.has(d.deviceId)) {
        byId.set(d.deviceId, d);
      } else {
        // Keep freshest playback status while preserving account/wifi badge if WS knows it
        const existing = byId.get(d.deviceId)!;
        if (d.updatedAt > existing.updatedAt) {
          byId.set(d.deviceId, { ...d, relation: existing.relation });
        }
      }
    }

    return Array.from(byId.values()).sort((a, b) => {
      if (a.isSelf !== b.isSelf) return a.isSelf ? -1 : 1;
      if (a.isPlaying !== b.isPlaying) return a.isPlaying ? -1 : 1;
      return a.deviceName.localeCompare(b.deviceName);
    });
  }

  public getSnapshot(): GlassiumConnectSnapshot {
    const devices = this.getMergedDevices();
    const remoteTargetDevice = this.remoteTargetDeviceId
      ? devices.find((d) => d.deviceId === this.remoteTargetDeviceId && !d.isSelf) || null
      : null;

    return {
      connected: this.wsConnected || Boolean(this.bc),
      transport: this.wsConnected && this.bc ? 'hybrid' : this.wsConnected ? 'ws' : 'broadcast',
      localDeviceId: this.localDeviceId,
      localDeviceName: this.localDeviceName,
      localDeviceType: this.localDeviceType,
      accountUid: this.accountUid,
      accountEmail: this.accountEmail,
      devices,
      remoteTargetDeviceId: remoteTargetDevice?.deviceId || null,
      remoteTargetDevice,
      lastEventMessage: this.lastEventMessage,
    };
  }

  private emitSnapshot(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((l) => l(snap));
  }

  public subscribe(listener: SnapshotListener): () => void {
    this.start();
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public onTransferReceived(listener: TransferListener): () => void {
    this.transferListeners.add(listener);
    return () => {
      this.transferListeners.delete(listener);
    };
  }

  public onRemoteCommandReceived(listener: RemoteCommandListener): () => void {
    this.commandListeners.add(listener);
    return () => {
      this.commandListeners.delete(listener);
    };
  }

  public setDeviceName(name: string): void {
    const cleaned = name.trim().slice(0, 64);
    if (!cleaned) return;
    this.localDeviceName = cleaned;
    saveDeviceName(cleaned);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify({ type: 'state_update', deviceName: cleaned }));
      } catch {
        // ignore
      }
    }
    this.postBroadcastState('peer_state');
    this.emitSnapshot();
  }

  public publishPlaybackState(state: {
    isPlaying: boolean;
    track: MonochromeTrack | null;
    currentTime: number;
    duration: number;
    volume: number;
  }): void {
    this.localPlaybackState = {
      isPlaying: state.isPlaying,
      track: state.track
        ? {
            ...state.track,
            // Trim heavy lyric arrays over the wire; receiver re-fetches from LRCLIB instantly
            lyrics: state.track.lyrics?.slice(0, 3) || [],
          }
        : null,
      currentTime: Number.isFinite(state.currentTime) ? state.currentTime : 0,
      duration: Number.isFinite(state.duration) ? state.duration : 0,
      volume: Number.isFinite(state.volume) ? state.volume : 0.85,
    };

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(
          JSON.stringify({
            type: 'state_update',
            deviceName: this.localDeviceName,
            ...this.localPlaybackState,
          })
        );
      } catch {
        // ignore
      }
    }
    this.postBroadcastState('peer_state');
  }

  public sendTransferAck(
    targetDeviceId?: string,
    ackMsgId?: string,
    ok = true,
    error?: string
  ): void {
    if (!targetDeviceId || !ackMsgId || targetDeviceId === this.localDeviceId) return;
    const ackCmd: ConnectRemoteCommand = {
      action: 'transfer-ack',
      msgId: ackMsgId,
      ok,
      error,
    };
    const isSameBrowserTab = this.tabPeers.has(targetDeviceId);
    if (isSameBrowserTab && this.bc) {
      try {
        this.bc.postMessage({
          type: 'remote_command',
          fromDeviceId: this.localDeviceId,
          fromDeviceName: this.localDeviceName,
          targetDeviceId,
          command: ackCmd,
        });
        return;
      } catch {
        // fall through to WS
      }
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(
          JSON.stringify({
            type: 'remote_command',
            targetDeviceId,
            command: ackCmd,
          })
        );
      } catch {
        // ignore
      }
    }
  }

  public async transferPlayback(
    targetDeviceId: string,
    payload: ConnectTransferPayload,
    timeoutMs = 15000
  ): Promise<{ acknowledged: boolean; reason?: string }> {
    if (!targetDeviceId || targetDeviceId === this.localDeviceId) {
      this.remoteTargetDeviceId = null;
      this.emitSnapshot();
      return { acknowledged: true };
    }
    const msgId = this.createMsgId();
    const cleanPayload: ConnectTransferPayload = {
      ...payload,
      msgId,
      track: payload.track ? { ...payload.track, lyrics: [] } : null,
      priorityQueue: payload.priorityQueue?.slice(0, 20).map((t) => ({ ...t, lyrics: [] })),
      upNextQueue: payload.upNextQueue?.slice(0, 30).map((t) => ({ ...t, lyrics: [] })),
    };

    const isSameBrowserTab = this.tabPeers.has(targetDeviceId);
    let sent = false;

    if (isSameBrowserTab && this.bc) {
      try {
        this.bc.postMessage({
          type: 'transfer_playback',
          fromDeviceId: this.localDeviceId,
          fromDeviceName: this.localDeviceName,
          targetDeviceId,
          payload: cleanPayload,
        });
        sent = true;
      } catch {
        // fallback to WS below
      }
    }

    if (!sent && this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(
          JSON.stringify({
            type: 'transfer_playback',
            targetDeviceId,
            payload: cleanPayload,
          })
        );
        sent = true;
      } catch {
        // ignore
      }
    }

    if (!sent) {
      return { acknowledged: false, reason: 'disconnected' };
    }

    const ackResult = await new Promise<{ acknowledged: boolean; reason?: string }>((resolve) => {
      const timer = window.setTimeout(() => {
        if (this.pendingTransferAcks.has(msgId)) {
          this.pendingTransferAcks.delete(msgId);
          resolve({ acknowledged: false, reason: 'timeout' });
        }
      }, timeoutMs);
      this.pendingTransferAcks.set(msgId, { resolve, timer });
    });

    if (ackResult.acknowledged) {
      this.remoteTargetDeviceId = targetDeviceId;
      this.emitSnapshot();
    }
    return ackResult;
  }

  public sendRemoteCommand(targetDeviceId: string, command: ConnectRemoteCommand): void {
    if (!targetDeviceId || targetDeviceId === this.localDeviceId) return;
    const cleanCmd: ConnectRemoteCommand = {
      ...command,
      msgId: command.msgId || this.createMsgId(),
      track: command.track ? { ...command.track, lyrics: [] } : undefined,
    };

    const isSameBrowserTab = this.tabPeers.has(targetDeviceId);
    if (isSameBrowserTab && this.bc) {
      try {
        this.bc.postMessage({
          type: 'remote_command',
          fromDeviceId: this.localDeviceId,
          fromDeviceName: this.localDeviceName,
          targetDeviceId,
          command: cleanCmd,
        });
        return;
      } catch {
        // fall through to WS
      }
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(
          JSON.stringify({
            type: 'remote_command',
            targetDeviceId,
            command: cleanCmd,
          })
        );
      } catch {
        // ignore
      }
    }
  }

  public setRemoteTarget(deviceId: string | null): void {
    this.remoteTargetDeviceId = deviceId === this.localDeviceId ? null : deviceId;
    this.emitSnapshot();
  }

  public async enumerateLocalAudioOutputs(): Promise<LocalAudioOutputDevice[]> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return [];
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const outputs = devices.filter((d) => d.kind === 'audiooutput');
      const btRegex =
        /bluetooth|airpods|buds|wf-|wh-|xm4|xm5|bose|jbl|zealot|beats|sony|headset|wireless|hands-free|a2dp/i;
      return outputs.map((d, idx) => {
        const label =
          d.label ||
          (d.deviceId === 'default'
            ? 'System Default Output'
            : d.deviceId === 'communications'
            ? 'Communications Audio Output'
            : `Audio Output #${idx + 1}`);
        return {
          deviceId: d.deviceId,
          label,
          isDefault: d.deviceId === 'default' || idx === 0,
          isBluetooth: btRegex.test(label),
        };
      });
    } catch {
      return [];
    }
  }
}

export const glassiumConnect = GlassiumConnectService.getInstance();
