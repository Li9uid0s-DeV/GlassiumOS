// -------------------------------------------------------------------------
// GlassiumOS 5 Global Audio Manager, Dolby Atmos 3D Spatial Engine & MediaSession
// Ensures a SINGLE HTMLAudioElement + Web Audio 3D DSP graph across the OS.
// -------------------------------------------------------------------------

import {
  MonochromeTrack,
  MusicSettingsConfig,
  AudioQualityTier,
  ActiveStreamVerificationInfo,
  PlaybackFailureInfo,
  AttemptedSourceEntry,
  deriveTrackQualityTier,
  detectTrackIdSource,
  extractTidalTrackId,
  fetchLrclibDurationHint,
  getMusicSettings,
  isUnofficialTrackCandidate,
  isUnofficialCoverOnly,
  doTrackVersionTagsMatch,
  isStrictTitleMatch,
  isStrictArtistMatch,
  isBackendReSearchAudioUrl,
  isHlsAudioUrl,
  canBrowserPlayHlsNatively,
  saveMusicSettings,
  resolveClientTidalProxyStream,
  resolveVerifiedOfficialStream,
} from './proxyService';
import { resolveBackendUrl, backendFetch } from './backendConfig';

export interface DeviceAudioCapability {
  sampleRateHz: number;
  maxChannelCount: number;
  supportsAtmosEac3: boolean;
  supportsFlac: boolean;
  outputKind: 'bluetooth' | 'wired-dac' | 'builtin';
  outputDeviceLabel: string;
  maxTier: AudioQualityTier;
  maxSpecLabel: string;
  bandwidthNoteJa: string;
  bandwidthNoteEn: string;
  probedAt: number;
}

export interface AudioQualityDiagnostics {
  trackMaxTier: AudioQualityTier;
  trackMaxSpec: string;
  deviceCapability: DeviceAudioCapability;
  currentOutputTier: AudioQualityTier;
  currentOutputSpec: string;
  spatialDspActive: boolean;
  spatialRoomModel: string;
  eqActive: boolean;
  eqPresetName: string;
  atmosFallbackUsed: boolean;
}

export const EQ_BAND_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;
export const EQ_BAND_LABELS = [
  '32Hz',
  '64Hz',
  '125Hz',
  '250Hz',
  '500Hz',
  '1kHz',
  '2kHz',
  '4kHz',
  '8kHz',
  '16kHz',
] as const;

function isStoredJa(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = localStorage.getItem('glassium-os-lang-v2');
    if (raw) {
      const parsed = raw.startsWith('"') ? JSON.parse(raw) : raw;
      return parsed !== 'en';
    }
  } catch {
    // ignore
  }
  return true;
}

export interface EqPresetDefinition {
  id: string;
  name: string;
  nameJa?: string;
  desc: string;
  descEn: string;
  preampDb: number;
  bands: number[]; // 10 bands (-12 to +12 dB)
}

export const BUILTIN_EQ_PRESETS: EqPresetDefinition[] = [
  {
    id: 'flat',
    name: 'Flat',
    desc: '色付けなしのフラットなスタジオ原音モニター特性 (0dB)',
    descEn: 'Uncolored flat studio reference monitor curve (0dB)',
    preampDb: 0,
    bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  {
    id: 'rock',
    name: 'Rock',
    desc: 'バスドラムの重厚なアタックとエレキギターのエッジ感・シンバルの抜けを強調',
    descEn: 'Punchy kick attack, crisp electric guitar edge, and shimmering cymbals',
    preampDb: -1.5,
    bands: [5.0, 4.2, 3.0, -1.5, -0.5, 2.5, 4.0, 4.5, 3.8, 3.2],
  },
  {
    id: 'pop',
    name: 'Pop',
    desc: 'ボーカルの艶やかな存在感とタイトなリズム隊を前面に引き出すポップス最適設定',
    descEn: 'Forward vocal presence with tight rhythm foundation for pop tracks',
    preampDb: -1.0,
    bands: [-1.0, 2.0, 3.8, 4.2, 2.5, 0.5, 1.8, 3.2, 2.8, 2.2],
  },
  {
    id: 'jazz',
    name: 'Jazz',
    desc: 'ウッドベースの豊かな胴鳴りとサックス・ピアノの温かいアコースティック倍音',
    descEn: 'Warm upright bass resonance with rich brass and piano harmonics',
    preampDb: -1.0,
    bands: [3.8, 3.2, 1.8, 2.2, -1.2, -1.2, 0.5, 1.8, 3.0, 3.5],
  },
  {
    id: 'classical',
    name: 'Classical',
    desc: 'オーケストラの広大なダイナミックレンジと弦楽器・ホール残響の繊細な空気感',
    descEn: 'Expansive orchestral dynamic range with delicate strings and hall air',
    preampDb: -0.5,
    bands: [4.2, 3.5, 2.5, 0.5, -1.0, -1.0, 0.0, 2.2, 3.5, 4.2],
  },
  {
    id: 'harman',
    name: 'Harman Target 2024',
    desc: '人間の聴覚特性に最も心地よいサブベース＋高域の伸び',
    descEn: 'Listener-preferred sub-bass shelf with smooth treble extension',
    preampDb: -1.5,
    bands: [5.5, 4.5, 2.0, -0.5, -1.0, 0.5, 2.5, 3.8, 3.0, 2.5],
  },
  {
    id: 'bass-boost',
    name: 'Deep Sub-Bass Boost',
    desc: '32Hz〜125Hzの重低音とキックのアタックを力強く増強',
    descEn: 'Reinforces 32Hz–125Hz deep sub-bass and kick drum impact',
    preampDb: -2.5,
    bands: [7.5, 6.5, 4.5, 1.5, 0, -0.5, 0.5, 1.5, 2.0, 1.5],
  },
  {
    id: 'edm-club',
    name: 'Electronic / Arena EDM',
    desc: 'ドンシャリ傾向のクラブサウンドと煌びやかなシンセ高域',
    descEn: 'V-shaped club low-end weight with bright synth highs',
    preampDb: -2.0,
    bands: [6.5, 5.5, 2.5, -1.5, -2.0, 0, 2.5, 4.5, 5.5, 5.0],
  },
  {
    id: 'small-speaker-rescue',
    name: 'Small / Built-in Speaker Rescue',
    nameJa: '小型・内蔵スピーカー補正',
    desc: 'ノートPCやスマホ・小型Bluetoothスピーカーの低域不足と箱鳴りを解消',
    descEn: 'Compensates for bass roll-off and boxiness on laptops and compact speakers',
    preampDb: -2.0,
    bands: [6.0, 7.0, 4.5, -2.0, -2.5, 1.5, 3.2, 3.8, 4.0, 3.5],
  },
];

const EQ_STORAGE_KEY = 'glasis_music_eq_v1';

interface StoredEqConfig {
  eqEnabled: boolean;
  eqBands: number[];
  eqPreampDb: number;
  eqPresetName: string;
  eqSpeakerModel: string;
  eqAiAnalysis: string;
}

function loadStoredEqConfig(): StoredEqConfig {
  try {
    const raw = localStorage.getItem(EQ_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.eqBands) && parsed.eqBands.length === 10) {
        return {
          eqEnabled: Boolean(parsed.eqEnabled ?? true),
          eqBands: parsed.eqBands.map((n: unknown) => Math.max(-12, Math.min(12, Number(n) || 0))),
          eqPreampDb: Math.max(-12, Math.min(12, Number(parsed.eqPreampDb) || 0)),
          eqPresetName: String(parsed.eqPresetName || 'Harman Target 2024'),
          eqSpeakerModel: String(parsed.eqSpeakerModel || ''),
          eqAiAnalysis: String(parsed.eqAiAnalysis || ''),
        };
      }
    }
  } catch {
    // ignore
  }
  return {
    eqEnabled: true,
    eqBands: [...BUILTIN_EQ_PRESETS[1].bands],
    eqPreampDb: BUILTIN_EQ_PRESETS[1].preampDb,
    eqPresetName: BUILTIN_EQ_PRESETS[1].name,
    eqSpeakerModel: '',
    eqAiAnalysis: '',
  };
}

function saveStoredEqConfig(cfg: StoredEqConfig) {
  try {
    localStorage.setItem(EQ_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export type SpatialRoomModel =
  | 'studio'
  | 'theater'
  | 'binaural'
  | 'concert-hall'
  | 'club-arena'
  | 'cathedral';

export interface SpatialAudioDetails {
  roomModel: SpatialRoomModel;
  azimuthDeg: number;      // -180 to +180 degrees
  elevationDeg: number;    // -45 to +45 degrees
  distanceMeters: number;  // 0.5 to 5.0 meters
  stereoWidth: number;     // 0 to 200 (%)
  reverbWet: number;       // 0 to 100 (%)
  roomDecaySec: number;    // 0.3 to 3.5 (seconds)
  crossfeed: number;       // 0 to 100 (%)
  subBassBoostDb: number;  // -6 to +12 (dB)
  vocalClarityDb: number;  // -6 to +12 (dB)
  airBrillianceDb: number; // -6 to +12 (dB)
  autoOrbit: boolean;      // 360-degree auto rotation
  orbitSpeed: number;      // 0.2 to 3.0
}

const SPATIAL_DETAILS_STORAGE_KEY = 'glasis_spatial_audio_details_v1';

export const DEFAULT_SPATIAL_DETAILS: SpatialAudioDetails = {
  roomModel: 'theater',
  azimuthDeg: 0,
  elevationDeg: 8,
  distanceMeters: 1.4,
  stereoWidth: 135,
  reverbWet: 24,
  roomDecaySec: 1.45,
  crossfeed: 32,
  subBassBoostDb: 4.5,
  vocalClarityDb: 3.0,
  airBrillianceDb: 4.0,
  autoOrbit: false,
  orbitSpeed: 1.0,
};

function loadStoredSpatialDetails(): SpatialAudioDetails {
  try {
    const raw = localStorage.getItem(SPATIAL_DETAILS_STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      return {
        roomModel: p.roomModel || DEFAULT_SPATIAL_DETAILS.roomModel,
        azimuthDeg: Math.max(-180, Math.min(180, Number(p.azimuthDeg ?? 0))),
        elevationDeg: Math.max(-45, Math.min(45, Number(p.elevationDeg ?? 8))),
        distanceMeters: Math.max(0.5, Math.min(5.0, Number(p.distanceMeters ?? 1.4))),
        stereoWidth: Math.max(0, Math.min(200, Number(p.stereoWidth ?? 135))),
        reverbWet: Math.max(0, Math.min(100, Number(p.reverbWet ?? 24))),
        roomDecaySec: Math.max(0.3, Math.min(3.5, Number(p.roomDecaySec ?? 1.45))),
        crossfeed: Math.max(0, Math.min(100, Number(p.crossfeed ?? 32))),
        subBassBoostDb: Math.max(-6, Math.min(12, Number(p.subBassBoostDb ?? 4.5))),
        vocalClarityDb: Math.max(-6, Math.min(12, Number(p.vocalClarityDb ?? 3.0))),
        airBrillianceDb: Math.max(-6, Math.min(12, Number(p.airBrillianceDb ?? 4.0))),
        autoOrbit: Boolean(p.autoOrbit),
        orbitSpeed: Math.max(0.2, Math.min(3.0, Number(p.orbitSpeed ?? 1.0))),
      };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_SPATIAL_DETAILS };
}

function saveStoredSpatialDetails(cfg: SpatialAudioDetails) {
  try {
    localStorage.setItem(SPATIAL_DETAILS_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export type DjFadeCurve = 'equal-power' | 'smooth' | 'linear';

export interface DjFadeConfig {
  enabled: boolean;
  fadeInSec: number;
  fadeOutSec: number;
  softPause: boolean;
  curve: DjFadeCurve;
}

const DJ_FADE_STORAGE_KEY = 'glassium_music_dj_fade_v1';

export const DEFAULT_DJ_FADE_CONFIG: DjFadeConfig = {
  enabled: true,
  fadeInSec: 1.5,
  fadeOutSec: 4.0,
  softPause: true,
  curve: 'equal-power',
};

function loadStoredDjFadeConfig(): DjFadeConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_DJ_FADE_CONFIG };
  try {
    const raw = localStorage.getItem(DJ_FADE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DJ_FADE_CONFIG };
    const parsed = JSON.parse(raw) as Partial<DjFadeConfig>;
    const curve: DjFadeCurve =
      parsed.curve === 'smooth' || parsed.curve === 'linear' || parsed.curve === 'equal-power'
        ? parsed.curve
        : DEFAULT_DJ_FADE_CONFIG.curve;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_DJ_FADE_CONFIG.enabled,
      fadeInSec: Number.isFinite(Number(parsed.fadeInSec))
        ? Math.max(0, Math.min(8, Math.round(Number(parsed.fadeInSec) * 2) / 2))
        : DEFAULT_DJ_FADE_CONFIG.fadeInSec,
      fadeOutSec: Number.isFinite(Number(parsed.fadeOutSec))
        ? Math.max(0, Math.min(12, Math.round(Number(parsed.fadeOutSec) * 2) / 2))
        : DEFAULT_DJ_FADE_CONFIG.fadeOutSec,
      softPause:
        typeof parsed.softPause === 'boolean' ? parsed.softPause : DEFAULT_DJ_FADE_CONFIG.softPause,
      curve,
    };
  } catch {
    return { ...DEFAULT_DJ_FADE_CONFIG };
  }
}

function saveStoredDjFadeConfig(cfg: DjFadeConfig): void {
  try {
    localStorage.setItem(DJ_FADE_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage quota errors
  }
}

export interface GlobalAudioState {
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  playbackRate: number;
  track: MonochromeTrack | null;
  statusMessage: string;
  error: string | null;
  dolbyAtmosEnabled: boolean;
  dolbyAtmosPreset: 'theater' | 'studio' | 'binaural';
  spatialDetails: SpatialAudioDetails;
  streamingQuality: 'lossless' | '320' | '192' | '128';
  sourceSite: MusicSettingsConfig['sourceSite'];
  eqEnabled: boolean;
  eqBands: number[];
  eqPreampDb: number;
  eqPresetName: string;
  eqSpeakerModel: string;
  eqAiAnalysis: string;
  activeStreamInfo: ActiveStreamVerificationInfo | null;
  playbackFailure: PlaybackFailureInfo | null;
  djFadeConfig: DjFadeConfig;
}

type AudioListener = (state: GlobalAudioState) => void;

class GlobalAudioManager {
  private static instance: GlobalAudioManager | null = null;
  private audio: HTMLAudioElement;
  private listeners: Set<AudioListener> = new Set();
  private state: GlobalAudioState;
  private playPromise: Promise<void> | null = null;
  private pendingTrack: MonochromeTrack | null = null;
  private playGeneration = 0;
  private fallbackAttemptedForTrackId: string | null = null;
  private runtimeFallbackUsedForTrackId: string | null = null;
  private stalledTimer: number | null = null;
  private isSwitchingFallback = false;

  // Web Audio API Dolby Atmos 3D Spatial Audio + 10-Band Parametric EQ Graph
  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private eqPreampNode: GainNode | null = null;
  private eqFilterNodes: BiquadFilterNode[] = [];
  private dryGainNode: GainNode | null = null;
  private atmosMasterGainNode: GainNode | null = null;
  private subBassFilter: BiquadFilterNode | null = null;
  private presenceFilter: BiquadFilterNode | null = null;
  private airShelfFilter: BiquadFilterNode | null = null;
  private widenerGainNode: GainNode | null = null;
  private crossLNode: GainNode | null = null;
  private crossRNode: GainNode | null = null;
  private hrtfPannerNode: PannerNode | null = null;
  private reverbConvolver: ConvolverNode | null = null;
  private reverbWetGain: GainNode | null = null;
  private compressorNode: DynamicsCompressorNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private retainedNodes: AudioNode[] = [];
  private graphConnected = false;
  private orbitTimer: number | null = null;
  private lastImpulseRoomModel: string = '';
  private lastImpulseDecay: number = 0;
  private activeSinkId: string = 'default';
  private cachedCapability: DeviceAudioCapability | null = null;
  private atmosFallbackUsed = false;
  private freqBuffer: Uint8Array<ArrayBuffer> | null = null;
  private activeExpectedDurationSec = 0;
  private isVerifyingStream = false;
  // DJ Fade-In / Fade-Out engine runtime state
  private fadeMultiplier = 1.0;
  private fadeRafId: number | null = null;
  private fadeTargetMode: 'none' | 'in' | 'pause-out' = 'none';
  private pendingFadeInOnPlay = false;

  private constructor() {
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.audio.crossOrigin = 'anonymous';

    const initialSettings = getMusicSettings();
    const initialEq = loadStoredEqConfig();
    const initialSpatial = loadStoredSpatialDetails();
    const initialDjFade = loadStoredDjFadeConfig();

    this.state = {
      isPlaying: false,
      isBuffering: false,
      currentTime: 0,
      duration: 0,
      volume: 0.85,
      isMuted: false,
      playbackRate: 1.0,
      track: null,
      statusMessage: 'Ready',
      error: null,
      dolbyAtmosEnabled: initialSettings.dolbyAtmosEnabled,
      dolbyAtmosPreset: initialSettings.dolbyAtmosPreset,
      spatialDetails: initialSpatial,
      streamingQuality: initialSettings.streamingQuality,
      sourceSite: initialSettings.sourceSite,
      eqEnabled: initialEq.eqEnabled,
      eqBands: initialEq.eqBands,
      eqPreampDb: initialEq.eqPreampDb,
      eqPresetName: initialEq.eqPresetName,
      eqSpeakerModel: initialEq.eqSpeakerModel,
      eqAiAnalysis: initialEq.eqAiAnalysis,
      activeStreamInfo: null,
      playbackFailure: null,
      djFadeConfig: initialDjFade,
    };

    this.setupAudioListeners();
    this.setupMediaSession();
    this.setupSettingsSyncListener();
    this.syncOrbitTimer();
  }

  private shapeFadeCurve(t01: number): number {
    const t = Math.max(0, Math.min(1, t01));
    const curve = this.state.djFadeConfig.curve;
    if (curve === 'linear') return t;
    if (curve === 'smooth') return t * t * (3 - 2 * t);
    return Math.sin(t * Math.PI * 0.5);
  }

  private dspPrefs: {
    exponentialVolume: boolean;
    replayGainMode: 'off' | 'track' | 'album';
    replayGainPreampDb: number;
    monoAudio: boolean;
    pauseOnMute: boolean;
    preservePitch: boolean;
    skipSilence: boolean;
  } = {
    exponentialVolume: false,
    replayGainMode: 'off',
    replayGainPreampDb: 0,
    monoAudio: false,
    pauseOnMute: false,
    preservePitch: true,
    skipSilence: false,
  };

  private applyEffectiveAudioVolume(): void {
    const rawVol = Math.max(0, Math.min(1, this.state.volume));
    const curvedVol = this.dspPrefs.exponentialVolume ? rawVol * rawVol : rawVol;
    const rgLinear =
      this.dspPrefs.replayGainMode !== 'off'
        ? Math.pow(10, Math.max(-12, Math.min(12, this.dspPrefs.replayGainPreampDb)) / 20)
        : 1.0;
    const target = this.state.isMuted
      ? 0
      : Math.max(0, Math.min(1, curvedVol * rgLinear * this.fadeMultiplier));
    try {
      this.audio.volume = target;
    } catch {
      // ignore out-of-range platform errors
    }
  }

  public setAudioDspPreferences(partial: Partial<typeof this.dspPrefs>): void {
    this.dspPrefs = { ...this.dspPrefs, ...partial };
    this.applyEffectiveAudioVolume();
    // Apply pitch preservation to underlying HTMLAudioElement
    try {
      const el = this.audio as HTMLAudioElement & {
        preservesPitch?: boolean;
        webkitPreservesPitch?: boolean;
        mozPreservesPitch?: boolean;
      };
      el.preservesPitch = this.dspPrefs.preservePitch;
      el.webkitPreservesPitch = this.dspPrefs.preservePitch;
      el.mozPreservesPitch = this.dspPrefs.preservePitch;
    } catch {
      // ignore unsupported browser property
    }
    // Apply mono channel collapse on audio graph output if connected
    if (this.analyserNode) {
      try {
        if (this.dspPrefs.monoAudio) {
          this.analyserNode.channelCount = 1;
          this.analyserNode.channelCountMode = 'explicit';
        } else {
          this.analyserNode.channelCount = 2;
          this.analyserNode.channelCountMode = 'max';
        }
      } catch {
        // ignore channel constraint errors
      }
    }
  }

  public setPreservesPitch(enabled: boolean): void {
    this.setAudioDspPreferences({ preservePitch: enabled });
  }

  private cancelFadeRamp(): void {
    if (this.fadeRafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.fadeRafId);
    }
    this.fadeRafId = null;
    this.fadeTargetMode = 'none';
  }

  private startFadeRamp(
    from: number,
    to: number,
    durationMs: number,
    mode: 'in' | 'pause-out',
    onDone?: () => void
  ): void {
    this.cancelFadeRamp();
    if (durationMs <= 16 || typeof window === 'undefined') {
      this.fadeMultiplier = to;
      this.applyEffectiveAudioVolume();
      onDone?.();
      return;
    }
    this.fadeTargetMode = mode;
    this.fadeMultiplier = from;
    this.applyEffectiveAudioVolume();
    const startTs = performance.now();
    const tick = (now: number) => {
      if (this.fadeTargetMode !== mode) return;
      const progress = Math.max(0, Math.min(1, (now - startTs) / durationMs));
      const shaped = this.shapeFadeCurve(progress);
      this.fadeMultiplier = from + (to - from) * shaped;
      this.applyEffectiveAudioVolume();
      if (progress < 1) {
        this.fadeRafId = window.requestAnimationFrame(tick);
      } else {
        this.fadeRafId = null;
        this.fadeTargetMode = 'none';
        this.fadeMultiplier = to;
        this.applyEffectiveAudioVolume();
        onDone?.();
      }
    };
    this.fadeRafId = window.requestAnimationFrame(tick);
  }

  public getDjFadeConfig(): DjFadeConfig {
    return { ...this.state.djFadeConfig };
  }

  public setDjFadeConfig(partial: Partial<DjFadeConfig>): void {
    const prev = this.state.djFadeConfig;
    const next: DjFadeConfig = {
      enabled: typeof partial.enabled === 'boolean' ? partial.enabled : prev.enabled,
      fadeInSec:
        partial.fadeInSec !== undefined
          ? Math.max(0, Math.min(8, Math.round(partial.fadeInSec * 2) / 2))
          : prev.fadeInSec,
      fadeOutSec:
        partial.fadeOutSec !== undefined
          ? Math.max(0, Math.min(12, Math.round(partial.fadeOutSec * 2) / 2))
          : prev.fadeOutSec,
      softPause: typeof partial.softPause === 'boolean' ? partial.softPause : prev.softPause,
      curve: partial.curve || prev.curve,
    };
    saveStoredDjFadeConfig(next);
    if (!next.enabled) {
      this.cancelFadeRamp();
      this.pendingFadeInOnPlay = false;
      this.fadeMultiplier = 1.0;
      this.applyEffectiveAudioVolume();
    }
    this.updateState({ djFadeConfig: next });
  }

  public static getInstance(): GlobalAudioManager {
    if (!GlobalAudioManager.instance) {
      GlobalAudioManager.instance = new GlobalAudioManager();
    }
    return GlobalAudioManager.instance;
  }

  private setupSettingsSyncListener() {
    if (typeof window === 'undefined') return;
    window.addEventListener('glassium-music-settings-changed', (evt: Event) => {
      const detail = (evt as CustomEvent<MusicSettingsConfig>).detail;
      if (!detail) return;
      this.updateState({
        dolbyAtmosEnabled: detail.dolbyAtmosEnabled,
        dolbyAtmosPreset: detail.dolbyAtmosPreset,
        streamingQuality: detail.streamingQuality,
        sourceSite: detail.sourceSite,
      });
      if (detail.dolbyAtmosEnabled) {
        this.ensureDolbyAtmosGraph();
      }
      this.applyDolbyAtmosParameters(detail.dolbyAtmosEnabled, detail.dolbyAtmosPreset);
    });

    // Pause Music automatically when Entertainment starts playing video/cinema
    window.addEventListener('glassium-media-focus', (evt: Event) => {
      const detail = (evt as CustomEvent<{ source?: string }>).detail;
      if (detail?.source === 'entertainment' && this.state.isPlaying) {
        this.pause();
      }
    });
  }

  private createImpulseResponse(
    ctx: AudioContext,
    roomModel: SpatialRoomModel | 'theater' | 'studio' | 'binaural',
    customDecaySec?: number
  ): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const defaultDuration =
      roomModel === 'cathedral'
        ? 2.6
        : roomModel === 'concert-hall'
        ? 2.1
        : roomModel === 'club-arena'
        ? 1.8
        : roomModel === 'theater'
        ? 1.55
        : roomModel === 'binaural'
        ? 1.15
        : 0.72;
    const durationSec = Math.max(0.25, Math.min(3.5, customDecaySec ?? defaultDuration));
    const decay =
      roomModel === 'cathedral'
        ? 2.2
        : roomModel === 'concert-hall'
        ? 2.6
        : roomModel === 'theater'
        ? 2.9
        : roomModel === 'binaural'
        ? 3.5
        : 4.4;
    const length = Math.max(1, Math.floor(sampleRate * durationSec));
    const impulse = ctx.createBuffer(2, length, sampleRate);
    const left = impulse.getChannelData(0);
    const right = impulse.getChannelData(1);

    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const env = Math.pow(1 - i / length, decay);
      const earlyBoost = t < 0.045 ? 1.3 * Math.sin(t * 420) : 1.0;
      left[i] = (Math.random() * 2 - 1) * env * earlyBoost;
      right[i] = (Math.random() * 2 - 1) * env * earlyBoost;
    }
    return impulse;
  }

  private ensureDolbyAtmosGraph() {
    if (typeof window === 'undefined') return;
    try {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextClass) return;

      if (!this.audioCtx) {
        this.audioCtx = new AudioContextClass();
      }
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      if (this.graphConnected) {
        this.applyEqParameters();
        this.applyDolbyAtmosParameters(this.state.dolbyAtmosEnabled, this.state.dolbyAtmosPreset);
        return;
      }

      const ctx = this.audioCtx;
      this.sourceNode = ctx.createMediaElementSource(this.audio);

      // 10-Band Parametric Equalizer Preamp + BiquadFilter Chain
      this.eqPreampNode = ctx.createGain();
      this.eqPreampNode.gain.value = 1.0;

      this.eqFilterNodes = EQ_BAND_FREQUENCIES.map((freq, idx) => {
        const filter = ctx.createBiquadFilter();
        if (idx === 0) {
          filter.type = 'lowshelf';
        } else if (idx === EQ_BAND_FREQUENCIES.length - 1) {
          filter.type = 'highshelf';
        } else {
          filter.type = 'peaking';
          filter.Q.value = 1.4;
        }
        filter.frequency.value = freq;
        filter.gain.value = this.state.eqEnabled ? (this.state.eqBands[idx] || 0) : 0;
        return filter;
      });

      this.dryGainNode = ctx.createGain();
      this.dryGainNode.gain.value = this.state.dolbyAtmosEnabled ? 0.0 : 1.0;

      this.subBassFilter = ctx.createBiquadFilter();
      this.subBassFilter.type = 'lowshelf';
      this.subBassFilter.frequency.value = 82;

      this.presenceFilter = ctx.createBiquadFilter();
      this.presenceFilter.type = 'peaking';
      this.presenceFilter.frequency.value = 3100;
      this.presenceFilter.Q.value = 0.85;

      this.airShelfFilter = ctx.createBiquadFilter();
      this.airShelfFilter.type = 'highshelf';
      this.airShelfFilter.frequency.value = 10200;

      // 3D HRTF Spatial Panner Node
      this.hrtfPannerNode = ctx.createPanner();
      this.hrtfPannerNode.panningModel = 'HRTF';
      this.hrtfPannerNode.distanceModel = 'inverse';
      this.hrtfPannerNode.refDistance = 1.0;
      this.hrtfPannerNode.maxDistance = 10.0;
      this.hrtfPannerNode.rolloffFactor = 0.75;

      const splitter = ctx.createChannelSplitter(2);
      const merger = ctx.createChannelMerger(2);
      const delayL = ctx.createDelay(0.05);
      const delayR = ctx.createDelay(0.05);
      delayL.delayTime.value = 0.013;
      delayR.delayTime.value = 0.017;

      this.widenerGainNode = ctx.createGain();
      this.crossLNode = ctx.createGain();
      this.crossRNode = ctx.createGain();
      this.crossLNode.gain.value = 0.36;
      this.crossRNode.gain.value = 0.36;

      this.reverbConvolver = ctx.createConvolver();
      this.reverbConvolver.buffer = this.createImpulseResponse(
        ctx,
        this.state.spatialDetails.roomModel || this.state.dolbyAtmosPreset,
        this.state.spatialDetails.roomDecaySec
      );
      this.lastImpulseRoomModel = this.state.spatialDetails.roomModel || this.state.dolbyAtmosPreset;
      this.lastImpulseDecay = this.state.spatialDetails.roomDecaySec;
      this.reverbWetGain = ctx.createGain();

      this.compressorNode = ctx.createDynamicsCompressor();
      this.compressorNode.threshold.value = -19;
      this.compressorNode.knee.value = 24;
      this.compressorNode.ratio.value = 3.2;
      this.compressorNode.attack.value = 0.004;
      this.compressorNode.release.value = 0.22;

      this.atmosMasterGainNode = ctx.createGain();
      this.atmosMasterGainNode.gain.value = this.state.dolbyAtmosEnabled ? 1.12 : 0.0;

      this.analyserNode = ctx.createAnalyser();
      this.analyserNode.fftSize = 128;
      this.analyserNode.smoothingTimeConstant = 0.78;

      // Retain references so V8 never garbage-collects intermediate nodes
      this.retainedNodes = [
        this.sourceNode,
        this.eqPreampNode,
        ...this.eqFilterNodes,
        this.dryGainNode,
        this.subBassFilter,
        this.presenceFilter,
        this.airShelfFilter,
        this.hrtfPannerNode,
        splitter,
        merger,
        delayL,
        delayR,
        this.crossLNode,
        this.crossRNode,
        this.widenerGainNode,
        this.reverbConvolver,
        this.reverbWetGain,
        this.compressorNode,
        this.atmosMasterGainNode,
        this.analyserNode,
      ];

      // Connect Source -> EQ Preamp -> 10-Band EQ Chain
      this.sourceNode.connect(this.eqPreampNode);
      let prevEqNode: AudioNode = this.eqPreampNode;
      for (const filterNode of this.eqFilterNodes) {
        prevEqNode.connect(filterNode);
        prevEqNode = filterNode;
      }

      // Connect end of 10-band EQ chain to both dry stereo path and Dolby Atmos 3D path
      prevEqNode.connect(this.dryGainNode);
      this.dryGainNode.connect(this.analyserNode);

      prevEqNode.connect(this.subBassFilter);
      this.subBassFilter.connect(this.presenceFilter);
      this.presenceFilter.connect(this.airShelfFilter);
      this.airShelfFilter.connect(this.hrtfPannerNode);

      this.hrtfPannerNode.connect(this.compressorNode);

      this.airShelfFilter.connect(splitter);
      splitter.connect(delayL, 0);
      splitter.connect(delayR, 1);
      delayL.connect(this.crossLNode);
      delayR.connect(this.crossRNode);
      this.crossLNode.connect(merger, 0, 1);
      this.crossRNode.connect(merger, 0, 0);
      merger.connect(this.widenerGainNode);
      this.widenerGainNode.connect(this.compressorNode);

      this.hrtfPannerNode.connect(this.reverbConvolver);
      this.reverbConvolver.connect(this.reverbWetGain);
      this.reverbWetGain.connect(this.compressorNode);

      this.compressorNode.connect(this.atmosMasterGainNode);
      this.atmosMasterGainNode.connect(this.analyserNode);
      this.analyserNode.connect(ctx.destination);

      this.graphConnected = true;
      this.applyEqParameters();
      this.applyDolbyAtmosParameters(this.state.dolbyAtmosEnabled, this.state.dolbyAtmosPreset);
    } catch (e) {
      console.warn('Dolby Atmos / EQ WebAudio init fallback to native output:', e);
    }
  }

  private vocalLevelPercent = 100;

  public getVocalLevel(): number {
    return this.vocalLevelPercent;
  }

  public setVocalLevel(percent: number) {
    this.vocalLevelPercent = Math.max(0, Math.min(130, Math.round(percent)));
    this.ensureDolbyAtmosGraph();
    this.applyEqParameters();
  }

  private applyEqParameters() {
    if (!this.graphConnected || !this.audioCtx) return;
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    const now = this.audioCtx.currentTime;
    const enabled = this.state.eqEnabled;

    if (this.eqPreampNode) {
      const targetLinear = enabled ? Math.pow(10, (this.state.eqPreampDb || 0) / 20) : 1.0;
      this.eqPreampNode.gain.setTargetAtTime(targetLinear, now, 0.03);
    }

    // Apple Music Sing / Karaoke Vocal Attenuation offset across vocal formants (250Hz - 4kHz)
    const vocalDelta = (this.vocalLevelPercent - 100) / 100; // -1.0 (0% karaoke) to +0.3 (130% boost)
    const vocalBandWeights = [0, 0, 0.15, 0.65, 0.95, 1.0, 1.0, 0.85, 0.2, 0];

    this.eqFilterNodes.forEach((node, idx) => {
      const baseDb = enabled ? Math.max(-12, Math.min(12, this.state.eqBands[idx] || 0)) : 0;
      const vocalOffsetDb =
        vocalDelta < 0
          ? vocalDelta * 13.5 * vocalBandWeights[idx]
          : vocalDelta * 8.0 * vocalBandWeights[idx];
      const targetDb = Math.max(-15, Math.min(15, baseDb + vocalOffsetDb));
      node.gain.setTargetAtTime(targetDb, now, 0.03);
    });
  }

  public setEqualizer(config: {
    enabled?: boolean;
    bands?: number[];
    preampDb?: number;
    presetName?: string;
    speakerModel?: string;
    aiAnalysis?: string;
  }) {
    this.ensureDolbyAtmosGraph();
    const nextEnabled = config.enabled !== undefined ? config.enabled : this.state.eqEnabled;
    const nextBands =
      config.bands && config.bands.length === 10
        ? config.bands.map((v) => Math.max(-12, Math.min(12, Math.round(Number(v) * 10) / 10)))
        : this.state.eqBands;
    const nextPreamp =
      config.preampDb !== undefined
        ? Math.max(-12, Math.min(12, Math.round(Number(config.preampDb) * 10) / 10))
        : this.state.eqPreampDb;
    const nextPresetName = config.presetName !== undefined ? config.presetName : this.state.eqPresetName;
    const nextSpeaker = config.speakerModel !== undefined ? config.speakerModel : this.state.eqSpeakerModel;
    const nextAnalysis = config.aiAnalysis !== undefined ? config.aiAnalysis : this.state.eqAiAnalysis;

    this.updateState({
      eqEnabled: nextEnabled,
      eqBands: nextBands,
      eqPreampDb: nextPreamp,
      eqPresetName: nextPresetName,
      eqSpeakerModel: nextSpeaker,
      eqAiAnalysis: nextAnalysis,
    });

    saveStoredEqConfig({
      eqEnabled: nextEnabled,
      eqBands: nextBands,
      eqPreampDb: nextPreamp,
      eqPresetName: nextPresetName,
      eqSpeakerModel: nextSpeaker,
      eqAiAnalysis: nextAnalysis,
    });

    this.applyEqParameters();
  }

  private applyDolbyAtmosParameters(
    enabled: boolean,
    preset: 'theater' | 'studio' | 'binaural'
  ) {
    if (!this.graphConnected || !this.audioCtx) return;
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    const now = this.audioCtx.currentTime;
    const sp = this.state.spatialDetails;

    if (!enabled) {
      if (this.dryGainNode) {
        this.dryGainNode.gain.setTargetAtTime(1.0, now, 0.04);
      }
      if (this.atmosMasterGainNode) {
        this.atmosMasterGainNode.gain.setTargetAtTime(0.0, now, 0.04);
      }
      return;
    }

    if (this.dryGainNode) {
      this.dryGainNode.gain.setTargetAtTime(0.0, now, 0.04);
    }
    if (this.atmosMasterGainNode) {
      this.atmosMasterGainNode.gain.setTargetAtTime(1.14, now, 0.04);
    }

    if (this.subBassFilter) {
      this.subBassFilter.gain.setTargetAtTime(sp.subBassBoostDb, now, 0.04);
    }
    if (this.presenceFilter) {
      this.presenceFilter.gain.setTargetAtTime(sp.vocalClarityDb, now, 0.04);
    }
    if (this.airShelfFilter) {
      this.airShelfFilter.gain.setTargetAtTime(sp.airBrillianceDb, now, 0.04);
    }
    if (this.widenerGainNode) {
      const widthGain = Math.max(0, Math.min(1.2, (sp.stereoWidth / 100) * 0.48));
      this.widenerGainNode.gain.setTargetAtTime(widthGain, now, 0.04);
    }
    if (this.crossLNode && this.crossRNode) {
      const cf = Math.max(0.05, Math.min(0.75, (sp.crossfeed / 100) * 0.6));
      this.crossLNode.gain.setTargetAtTime(cf, now, 0.04);
      this.crossRNode.gain.setTargetAtTime(cf, now, 0.04);
    }
    if (this.reverbWetGain) {
      const wet = Math.max(0, Math.min(0.85, (sp.reverbWet / 100) * 0.75));
      this.reverbWetGain.gain.setTargetAtTime(wet, now, 0.04);
    }

    if (this.hrtfPannerNode) {
      const azRad = (sp.azimuthDeg * Math.PI) / 180;
      const elRad = (sp.elevationDeg * Math.PI) / 180;
      const dist = Math.max(0.5, sp.distanceMeters);
      const x = dist * Math.sin(azRad) * Math.cos(elRad);
      const y = dist * Math.sin(elRad);
      const z = -dist * Math.cos(azRad) * Math.cos(elRad);
      if (this.hrtfPannerNode.positionX) {
        this.hrtfPannerNode.positionX.setTargetAtTime(x, now, 0.04);
        this.hrtfPannerNode.positionY.setTargetAtTime(y, now, 0.04);
        this.hrtfPannerNode.positionZ.setTargetAtTime(z, now, 0.04);
      } else {
        this.hrtfPannerNode.setPosition(x, y, z);
      }
    }

    const effectiveRoom = sp.roomModel || preset;
    if (
      this.reverbConvolver &&
      this.audioCtx &&
      (this.lastImpulseRoomModel !== effectiveRoom ||
        Math.abs(this.lastImpulseDecay - sp.roomDecaySec) > 0.08)
    ) {
      try {
        this.reverbConvolver.buffer = this.createImpulseResponse(
          this.audioCtx,
          effectiveRoom,
          sp.roomDecaySec
        );
        this.lastImpulseRoomModel = effectiveRoom;
        this.lastImpulseDecay = sp.roomDecaySec;
      } catch {
        // ignore
      }
    }
  }

  private lastOrbitNotifyMs = 0;

  private syncOrbitTimer() {
    if (typeof window === 'undefined') return;
    if (this.orbitTimer) {
      window.clearInterval(this.orbitTimer);
      this.orbitTimer = null;
    }
    if (this.state.dolbyAtmosEnabled && this.state.spatialDetails.autoOrbit) {
      this.orbitTimer = window.setInterval(() => {
        if (!this.state.isPlaying || !this.state.dolbyAtmosEnabled || !this.state.spatialDetails.autoOrbit) {
          return;
        }
        const step = 4.0 * (this.state.spatialDetails.orbitSpeed || 1.0);
        let nextAz = this.state.spatialDetails.azimuthDeg + step;
        if (nextAz > 180) nextAz -= 360;
        const nextSpatial: SpatialAudioDetails = {
          ...this.state.spatialDetails,
          azimuthDeg: Math.round(nextAz),
        };
        this.state = { ...this.state, spatialDetails: nextSpatial };
        this.applyDolbyAtmosParameters(this.state.dolbyAtmosEnabled, this.state.dolbyAtmosPreset);
        const nowMs = Date.now();
        if (nowMs - this.lastOrbitNotifyMs >= 500) {
          this.lastOrbitNotifyMs = nowMs;
          this.listeners.forEach((l) => l(this.getState()));
        }
      }, 120);
    }
  }

  public setSpatialDetails(partial: Partial<SpatialAudioDetails>) {
    const next: SpatialAudioDetails = {
      ...this.state.spatialDetails,
      ...partial,
    };
    let mappedPreset: 'theater' | 'studio' | 'binaural' = this.state.dolbyAtmosPreset;
    if (partial.roomModel) {
      if (partial.roomModel === 'studio') mappedPreset = 'studio';
      else if (partial.roomModel === 'binaural') mappedPreset = 'binaural';
      else mappedPreset = 'theater';
    }
    saveStoredSpatialDetails(next);
    if (!this.state.dolbyAtmosEnabled) {
      this.ensureDolbyAtmosGraph();
    }
    this.updateState({
      spatialDetails: next,
      dolbyAtmosPreset: mappedPreset,
    });
    this.applyDolbyAtmosParameters(this.state.dolbyAtmosEnabled, mappedPreset);
    this.syncOrbitTimer();
  }

  public setDolbyAtmos(
    enabled: boolean,
    preset: 'theater' | 'studio' | 'binaural' = this.state.dolbyAtmosPreset
  ) {
    if (enabled) {
      this.ensureDolbyAtmosGraph();
    }
    let nextSpatial = { ...this.state.spatialDetails };
    if (preset === 'theater') {
      nextSpatial = {
        ...nextSpatial,
        roomModel: 'theater',
        stereoWidth: 145,
        reverbWet: 26,
        roomDecaySec: 1.55,
        subBassBoostDb: 4.8,
        vocalClarityDb: 3.2,
        airBrillianceDb: 4.2,
      };
    } else if (preset === 'binaural') {
      nextSpatial = {
        ...nextSpatial,
        roomModel: 'binaural',
        stereoWidth: 165,
        reverbWet: 18,
        roomDecaySec: 1.15,
        crossfeed: 48,
        subBassBoostDb: 3.6,
        vocalClarityDb: 4.2,
        airBrillianceDb: 4.8,
      };
    } else if (preset === 'studio') {
      nextSpatial = {
        ...nextSpatial,
        roomModel: 'studio',
        stereoWidth: 118,
        reverbWet: 12,
        roomDecaySec: 0.72,
        crossfeed: 22,
        subBassBoostDb: 2.6,
        vocalClarityDb: 2.5,
        airBrillianceDb: 3.2,
      };
    }
    saveStoredSpatialDetails(nextSpatial);
    saveMusicSettings({ dolbyAtmosEnabled: enabled, dolbyAtmosPreset: preset });
    this.updateState({
      dolbyAtmosEnabled: enabled,
      dolbyAtmosPreset: preset,
      spatialDetails: nextSpatial,
    });
    this.applyDolbyAtmosParameters(enabled, preset);
    this.syncOrbitTimer();
  }

  public getFrequencySpectrum(): Uint8Array | null {
    if (!this.analyserNode || !this.state.isPlaying) return null;
    if (!this.freqBuffer || this.freqBuffer.length !== this.analyserNode.frequencyBinCount) {
      this.freqBuffer = new Uint8Array(new ArrayBuffer(this.analyserNode.frequencyBinCount));
    }
    this.analyserNode.getByteFrequencyData(this.freqBuffer);
    return this.freqBuffer;
  }

  /**
   * Returns normalized low/mid beat energy (0.0 .. 1.0) for beat-reactive Physilyrics particles.
   */
  public getBeatEnergy(): number {
    if (!this.state.isPlaying) return 0;
    const spec = this.getFrequencySpectrum();
    if (!spec || spec.length === 0) return 0.18;
    const bins = Math.min(12, spec.length);
    let sum = 0;
    for (let i = 0; i < bins; i++) {
      sum += spec[i];
    }
    return Math.max(0, Math.min(1, sum / (bins * 255)));
  }

  /**
   * Live hardware & browser audio capability probe (Amazon Music-style diagnostics).
   */
  public async probeDeviceAudioCapability(forceRefresh = false): Promise<DeviceAudioCapability> {
    if (this.cachedCapability && !forceRefresh && Date.now() - this.cachedCapability.probedAt < 15000) {
      return this.cachedCapability;
    }

    let sampleRateHz = this.audioCtx?.sampleRate || 48000;
    let maxChannelCount = this.audioCtx?.destination?.maxChannelCount || 2;

    if (!this.audioCtx && typeof window !== 'undefined') {
      try {
        const AC =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AC) {
          const probeCtx = new AC();
          sampleRateHz = probeCtx.sampleRate || 48000;
          maxChannelCount = probeCtx.destination?.maxChannelCount || 2;
          probeCtx.close().catch(() => {});
        }
      } catch {
        // ignore probe error
      }
    }

    let supportsAtmosEac3 = false;
    let supportsFlac = true;
    try {
      if (typeof navigator !== 'undefined' && navigator.mediaCapabilities?.decodingInfo) {
        const [ec3Info, flacInfo] = await Promise.all([
          navigator.mediaCapabilities
            .decodingInfo({
              type: 'file',
              audio: {
                contentType: 'audio/mp4; codecs="ec-3"',
                channels: '6',
                bitrate: 768000,
                samplerate: 48000,
              },
            })
            .catch(() => ({ supported: false })),
          navigator.mediaCapabilities
            .decodingInfo({
              type: 'file',
              audio: {
                contentType: 'audio/flac',
                channels: '2',
                bitrate: 1411000,
                samplerate: 48000,
              },
            })
            .catch(() => ({ supported: true })),
        ]);
        supportsAtmosEac3 = Boolean(ec3Info?.supported);
        supportsFlac = Boolean(flacInfo?.supported);
      } else if (typeof this.audio.canPlayType === 'function') {
        supportsAtmosEac3 = this.audio.canPlayType('audio/mp4; codecs="ec-3"') !== '';
        supportsFlac = this.audio.canPlayType('audio/flac') !== '';
      }
    } catch {
      supportsAtmosEac3 = false;
    }

    let outputKind: 'bluetooth' | 'wired-dac' | 'builtin' = 'builtin';
    let outputDeviceLabel = 'System Audio Output';
    try {
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
        const devs = await navigator.mediaDevices.enumerateDevices();
        const outputs = devs.filter((d) => d.kind === 'audiooutput');
        const active =
          outputs.find((d) => d.deviceId === this.activeSinkId) ||
          outputs.find((d) => d.deviceId === 'default') ||
          outputs[0];
        if (active?.label) {
          outputDeviceLabel = active.label;
          if (
            /bluetooth|airpods|buds|wf-|wh-|xm4|xm5|bose|jbl|zealot|beats|wireless|a2dp|hands-free/i.test(
              active.label
            )
          ) {
            outputKind = 'bluetooth';
          } else if (/usb|dac|interface|scarlett|fiio|ifi|headphone|aux|line out|hdmi|displayport/i.test(active.label)) {
            outputKind = 'wired-dac';
          }
        }
      }
    } catch {
      // ignore enumeration restrictions
    }

    const khzLabel = sampleRateHz >= 1000 ? `${(sampleRateHz / 1000).toFixed(sampleRateHz % 1000 === 0 ? 0 : 1)}kHz` : `${sampleRateHz}Hz`;
    const maxTier: AudioQualityTier = supportsAtmosEac3
      ? 'DOLBY ATMOS'
      : sampleRateHz >= 96000 && outputKind !== 'bluetooth'
      ? 'ULTRA HD'
      : supportsFlac
      ? 'HD'
      : 'SD';

    const maxSpecLabel =
      outputKind === 'bluetooth'
        ? `Bluetooth A2DP · 16-bit / ${khzLabel} (${maxChannelCount}ch)`
        : supportsAtmosEac3
        ? `Dolby Atmos E-AC-3 · 24-bit / ${khzLabel} (${maxChannelCount}ch)`
        : `24-bit / ${khzLabel} PCM (${maxChannelCount}ch)`;

    const bandwidthNoteJa =
      outputKind === 'bluetooth'
        ? 'Bluetooth 接続を検出：無線帯域の制約により AAC / SBC / LDAC 等で再エンコード出力されます。'
        : outputKind === 'wired-dac'
        ? `有線 / USB DAC 出力を検出：最大 ${khzLabel} の広帯域ロスレス出力に対応しています。`
        : supportsAtmosEac3
        ? `ネイティブ Dolby Atmos (E-AC-3) デコード対応 · 最大 ${khzLabel} (${maxChannelCount}ch)`
        : `ブラウザはネイティブ E-AC-3 非対応のため、Atmos 楽曲は自動的に FLAC ロスレスへ無音フォールバックし、必要に応じて HRTF 空間オーディオ DSP を適用します。`;

    const bandwidthNoteEn =
      outputKind === 'bluetooth'
        ? 'Bluetooth audio output detected: wireless codec bandwidth limits true hi-res bit-perfect transport.'
        : outputKind === 'wired-dac'
        ? `Wired / USB DAC output detected: supports wide-bandwidth lossless output up to ${khzLabel}.`
        : supportsAtmosEac3
        ? `Native Dolby Atmos (E-AC-3) decode supported · Up to ${khzLabel} (${maxChannelCount}ch)`
        : `Browser lacks native E-AC-3 decode; Atmos tracks silently fall back to Lossless FLAC with optional HRTF Spatial Audio DSP.`;

    const cap: DeviceAudioCapability = {
      sampleRateHz,
      maxChannelCount,
      supportsAtmosEac3,
      supportsFlac,
      outputKind,
      outputDeviceLabel,
      maxTier,
      maxSpecLabel,
      bandwidthNoteJa,
      bandwidthNoteEn,
      probedAt: Date.now(),
    };
    this.cachedCapability = cap;
    return cap;
  }

  public getQualityDiagnostics(): AudioQualityDiagnostics {
    const fallbackCap: DeviceAudioCapability = this.cachedCapability || {
      sampleRateHz: this.audioCtx?.sampleRate || 48000,
      maxChannelCount: this.audioCtx?.destination?.maxChannelCount || 2,
      supportsAtmosEac3: false,
      supportsFlac: true,
      outputKind: 'builtin',
      outputDeviceLabel: 'System Audio Output',
      maxTier: 'HD',
      maxSpecLabel: `24-bit / ${((this.audioCtx?.sampleRate || 48000) / 1000).toFixed(0)}kHz PCM (2ch)`,
      bandwidthNoteJa: '出力デバイスの音響性能を診断しています...',
      bandwidthNoteEn: 'Probing audio output capability...',
      probedAt: 0,
    };

    const trackQuality = deriveTrackQualityTier(this.state.track);
    const khz = `${(fallbackCap.sampleRateHz / 1000).toFixed(fallbackCap.sampleRateHz % 1000 === 0 ? 0 : 1)}kHz`;
    const effectiveOutputTier: AudioQualityTier =
      this.state.dolbyAtmosEnabled && fallbackCap.supportsAtmosEac3
        ? 'DOLBY ATMOS'
        : this.state.streamingQuality === 'lossless'
        ? fallbackCap.sampleRateHz >= 96000 && fallbackCap.outputKind !== 'bluetooth'
          ? 'ULTRA HD'
          : 'HD'
        : 'SD';

    const currentOutputSpec =
      this.state.streamingQuality === 'lossless'
        ? `${fallbackCap.sampleRateHz >= 96000 ? '24-bit' : '16-bit'} / ${khz} FLAC${
            this.state.dolbyAtmosEnabled ? ' + HRTF 3D Spatial DSP' : ''
          }`
        : `${this.state.streamingQuality} kbps Stream / ${khz}${
            this.state.dolbyAtmosEnabled ? ' + HRTF 3D Spatial DSP' : ''
          }`;

    return {
      trackMaxTier: trackQuality.tier,
      trackMaxSpec: trackQuality.specLabel,
      deviceCapability: fallbackCap,
      currentOutputTier: effectiveOutputTier,
      currentOutputSpec,
      spatialDspActive: this.state.dolbyAtmosEnabled,
      spatialRoomModel: this.state.spatialDetails.roomModel || this.state.dolbyAtmosPreset,
      eqActive: this.state.eqEnabled,
      eqPresetName: this.state.eqPresetName,
      atmosFallbackUsed: this.atmosFallbackUsed,
    };
  }

  public getActiveSinkId(): string {
    return this.activeSinkId;
  }

  public async setSinkId(deviceId: string): Promise<boolean> {
    const audioEl = this.audio as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
    if (typeof audioEl.setSinkId !== 'function') {
      return false;
    }
    try {
      await audioEl.setSinkId(deviceId);
      this.activeSinkId = deviceId || 'default';
      await this.probeDeviceAudioCapability(true);
      this.listeners.forEach((l) => l(this.getState()));
      return true;
    } catch {
      return false;
    }
  }

  public async promptRemotePlayback(): Promise<{ ok: boolean; reason?: string }> {
    const audioEl = this.audio as HTMLAudioElement & {
      remote?: { prompt?: () => Promise<void>; state?: string };
    };
    if (!audioEl.remote || typeof audioEl.remote.prompt !== 'function') {
      return { ok: false, reason: 'unsupported' };
    }
    try {
      await audioEl.remote.prompt();
      return { ok: true };
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      return { ok: false, reason: name || 'cancelled' };
    }
  }

  private clearStalledTimer(): void {
    if (this.stalledTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.stalledTimer);
      this.stalledTimer = null;
    }
  }

  private getEffectiveDuration(): number {
    if (Number.isFinite(this.audio.duration) && this.audio.duration > 0) {
      return this.audio.duration;
    }
    const trackDur = this.state.track?.duration;
    if (typeof trackDur === 'number' && Number.isFinite(trackDur) && trackDur > 0) {
      return trackDur;
    }
    return 0;
  }

  private isLocalAudioTrack(track: MonochromeTrack | null): boolean {
    if (!track) return false;
    return (
      (typeof track.audioUrl === 'string' && /^(data:audio\/|blob:)/i.test(track.audioUrl)) ||
      (typeof track.sourceUrl === 'string' && /^(data:audio\/|blob:)/i.test(track.sourceUrl))
    );
  }

  private scheduleStalledFallback(): void {
    if (typeof window === 'undefined') return;
    this.clearStalledTimer();
    const currentTrack = this.state.track;
    const gen = this.playGeneration;
    if (
      !currentTrack ||
      this.isLocalAudioTrack(currentTrack) ||
      this.isSwitchingFallback ||
      this.runtimeFallbackUsedForTrackId === currentTrack.id
    ) {
      return;
    }
    this.stalledTimer = window.setTimeout(() => {
      this.stalledTimer = null;
      if (gen !== this.playGeneration) return;
      if (this.audio.paused || !this.state.track || this.state.track.id !== currentTrack.id) return;
      if (this.audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) return;
      if (this.isSwitchingFallback || this.runtimeFallbackUsedForTrackId === currentTrack.id) return;
      this.runtimeFallbackUsedForTrackId = currentTrack.id;
      const cleanArtist = this.extractCleanArtist(currentTrack.artist);
      void this.tryFullLengthFallback(currentTrack, cleanArtist, this.audio.currentTime || 0, true, gen);
    }, 6500);
  }

  private setupAudioListeners() {
    const a = this.audio;

    a.addEventListener('loadstart', () => {
      this.updateState({ isBuffering: true, error: null });
    });

    a.addEventListener('canplay', () => {
      this.clearStalledTimer();
      this.updateState({ isBuffering: false });
    });

    a.addEventListener('loadedmetadata', () => {
      this.clearStalledTimer();
      if (Number.isFinite(a.duration) && a.duration > 0) {
        const realDur = Math.round(a.duration);
        const isShortPreview = realDur > 5 && realDur <= 38;
        const currentTrack = this.state.track;
        const gen = this.playGeneration;
        this.updateState({
          duration: a.duration,
          track: currentTrack
            ? {
                ...currentTrack,
                duration: isShortPreview
                  ? currentTrack.duration && currentTrack.duration > 38
                    ? currentTrack.duration
                    : realDur
                  : realDur,
                isPreview: isShortPreview ? true : currentTrack.isPreview,
                bitrate: isShortPreview ? '256 kbps AAC Preview (30s)' : currentTrack.bitrate,
              }
            : null,
        });

        // If the loaded stream is only a 30s preview and we haven't tried full-length fallbacks yet,
        // automatically switch to Piped -> Invidious full-length stream!
        if (
          isShortPreview &&
          currentTrack &&
          !this.isSwitchingFallback &&
          this.fallbackAttemptedForTrackId !== currentTrack.id &&
          !this.isLocalAudioTrack(currentTrack)
        ) {
          this.fallbackAttemptedForTrackId = currentTrack.id;
          const cleanArtist = this.extractCleanArtist(currentTrack.artist);
          void this.tryFullLengthFallback(currentTrack, cleanArtist, a.currentTime || 0, true, gen);
        }
      }
    });

    a.addEventListener('playing', () => {
      this.clearStalledTimer();
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      const dj = this.state.djFadeConfig;
      if (this.pendingFadeInOnPlay && dj.enabled && dj.fadeInSec > 0) {
        this.pendingFadeInOnPlay = false;
        this.startFadeRamp(0.02, 1.0, Math.round(dj.fadeInSec * 1000), 'in');
      } else if (this.fadeTargetMode !== 'in' && this.fadeMultiplier < 0.99) {
        this.startFadeRamp(this.fadeMultiplier, 1.0, dj.enabled && dj.softPause ? 260 : 0, 'in');
      }
      this.updateState({ isPlaying: true, isBuffering: false, error: null });
      this.syncMediaSessionState('playing');
    });

    a.addEventListener('pause', () => {
      this.clearStalledTimer();
      this.updateState({ isPlaying: false });
      this.syncMediaSessionState('paused');
    });

    a.addEventListener('stalled', () => {
      if (this.state.isPlaying) {
        this.updateState({ isBuffering: true });
        this.scheduleStalledFallback();
      }
    });

    a.addEventListener('waiting', () => {
      if (this.state.isPlaying) {
        this.updateState({ isBuffering: true });
        this.scheduleStalledFallback();
      }
    });

    a.addEventListener('timeupdate', () => {
      if (Number.isFinite(a.currentTime)) {
        this.clearStalledTimer();
        const effDur = this.getEffectiveDuration();
        const dj = this.state.djFadeConfig;
        if (
          this.state.isPlaying &&
          dj.enabled &&
          dj.fadeOutSec > 0 &&
          this.fadeTargetMode !== 'pause-out' &&
          effDur > dj.fadeOutSec + 2.5
        ) {
          const remaining = effDur - a.currentTime;
          if (remaining > 0 && remaining <= dj.fadeOutSec) {
            if (this.fadeTargetMode === 'in') {
              this.cancelFadeRamp();
            }
            const ratio = Math.max(0, Math.min(1, remaining / dj.fadeOutSec));
            this.fadeMultiplier = this.shapeFadeCurve(ratio);
            this.applyEffectiveAudioVolume();
          } else if (this.fadeTargetMode === 'none' && this.fadeMultiplier < 0.99) {
            this.fadeMultiplier = 1.0;
            this.applyEffectiveAudioVolume();
          }
        }
        this.updateState({
          currentTime: a.currentTime,
          duration: effDur,
        });
        this.updateMediaPositionState();
      }
    });

    a.addEventListener('durationchange', () => {
      if (Number.isFinite(a.duration) && a.duration > 0) {
        const actualDur = Math.round(a.duration);
        if (Math.abs(this.state.duration - a.duration) > 0.25) {
          this.updateState({ duration: a.duration });
        }
        const currentTrack = this.state.track;
        const expDur = this.activeExpectedDurationSec;
        if (
          !this.isVerifyingStream &&
          this.state.isPlaying &&
          currentTrack &&
          !this.isLocalAudioTrack(currentTrack) &&
          ((actualDur > 5 && actualDur <= 38) ||
            (expDur > 40 && actualDur > 38 && Math.abs(actualDur - expDur) > 12))
        ) {
          const delta = expDur > 40 ? Math.round(actualDur - expDur) : 0;
          try {
            a.pause();
            a.src = '';
          } catch {
            // ignore
          }
          const failure: PlaybackFailureInfo = {
            trackId: currentTrack.id,
            trackTitle: currentTrack.title,
            trackArtist: this.extractCleanArtist(currentTrack.artist),
            reasonCode: 'duration_mismatch',
            messageJa:
              actualDur <= 38
                ? `30秒プレビュー音源（${actualDur}秒）を検出したため再生を停止しました。`
                : `別曲の可能性を検出したため再生を停止しました（期待尺 ${expDur}秒 / 実尺 ${actualDur}秒・差 ${Math.abs(delta)}秒）。`,
            messageEn:
              actualDur <= 38
                ? `Playback stopped: detected a ${actualDur}s preview stream instead of the full official track.`
                : `Playback stopped: possible wrong track detected (expected ${expDur}s, actual ${actualDur}s, delta ${Math.abs(delta)}s > 12s).`,
            expectedDurationSec: expDur > 40 ? expDur : undefined,
            actualDurationSec: actualDur,
            attemptedSources: [
              ...(this.state.activeStreamInfo?.attemptedSources || []),
              {
                source: this.state.activeStreamInfo?.sourceLabel || '再生後実尺検証',
                status: 'no_match',
                detail: `再生後実尺不一致 (${actualDur}s vs 期待 ${expDur}s)`,
              },
            ],
            failedAt: Date.now(),
          };
          this.updateState({
            isPlaying: false,
            isBuffering: false,
            error: isStoredJa() ? failure.messageJa : failure.messageEn,
            playbackFailure: failure,
            activeStreamInfo: null,
            statusMessage: isStoredJa() ? failure.messageJa : failure.messageEn,
          });
          return;
        }
        this.updateState({ duration: a.duration });
      }
    });

    a.addEventListener('ended', () => {
      this.clearStalledTimer();
      this.updateState({ isPlaying: false, currentTime: 0 });
      this.syncMediaSessionState('none');
      window.dispatchEvent(new CustomEvent('glassium-music-event', { detail: { event: 'track-ended' } }));
    });

    a.addEventListener('error', () => {
      this.clearStalledTimer();
      if (!a.error || a.error.code === MediaError.MEDIA_ERR_ABORTED) return;
      const currentTrack = this.state.track;
      const gen = this.playGeneration;

      // During active playTrack() cascade, let the promise catch handle source rotation cleanly.
      if (this.playPromise) return;

      if (
        currentTrack &&
        !this.isLocalAudioTrack(currentTrack) &&
        !this.isSwitchingFallback &&
        this.runtimeFallbackUsedForTrackId !== currentTrack.id
      ) {
        this.runtimeFallbackUsedForTrackId = currentTrack.id;
        this.updateState({
          isBuffering: true,
          statusMessage: isStoredJa()
            ? 'ストリームエラーを検出：別ソースへ自動切替中...'
            : 'Stream error detected: switching to alternate source...',
        });
        const cleanArtist = this.extractCleanArtist(currentTrack.artist);
        void this.tryFullLengthFallback(currentTrack, cleanArtist, a.currentTime || 0, false, gen).then((ok) => {
          if (!ok && gen === this.playGeneration) {
            const errMsg = isStoredJa()
              ? `音声ストリームの再生に失敗しました（コード ${a.error?.code ?? '?'}）`
              : `Audio playback failed (code ${a.error?.code ?? '?'})`;
            this.updateState({
              isPlaying: false,
              isBuffering: false,
              error: errMsg,
              statusMessage: errMsg,
            });
          }
        });
        return;
      }

      const errMsg = isStoredJa()
        ? `音声ストリームの再生に失敗しました（コード ${a.error.code}）`
        : `Audio playback error (code ${a.error.code})`;
      this.updateState({
        isPlaying: false,
        isBuffering: false,
        error: errMsg,
        statusMessage: errMsg,
      });
    });
  }

  private setupMediaSession() {
    if (typeof window === 'undefined' || !('mediaSession' in navigator)) return;

    try {
      navigator.mediaSession.setActionHandler('play', () => {
        this.resume();
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        this.pause();
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => {
        window.dispatchEvent(new CustomEvent('glassium-music-command', { detail: { action: 'prev' } }));
      });
      navigator.mediaSession.setActionHandler('nexttrack', () => {
        window.dispatchEvent(new CustomEvent('glassium-music-command', { detail: { action: 'next' } }));
      });
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (details.seekTime !== undefined && details.seekTime !== null) {
          this.seek(details.seekTime);
        }
      });
    } catch {
      // ignore media session registration error
    }
  }

  private syncMediaSessionMetadata(track: MonochromeTrack) {
    if (typeof window === 'undefined' || !('mediaSession' in navigator)) return;

    try {
      const artworkSrc =
        track.artworkUrl ||
        'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="512" height="512" fill="%23fa243c"/></svg>';

      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: track.album || 'GlassiumOS Music',
        artwork: [
          { src: artworkSrc, sizes: '96x96', type: 'image/png' },
          { src: artworkSrc, sizes: '128x128', type: 'image/png' },
          { src: artworkSrc, sizes: '256x256', type: 'image/png' },
          { src: artworkSrc, sizes: '512x512', type: 'image/png' },
        ],
      });
    } catch {
      // ignore
    }
  }

  private syncMediaSessionState(state: 'playing' | 'paused' | 'none') {
    if (typeof window === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = state;
    } catch {
      // ignore
    }
  }

  private updateMediaPositionState() {
    if (typeof window === 'undefined' || !('mediaSession' in navigator)) return;
    if (!('setPositionState' in navigator.mediaSession)) return;

    try {
      const dur =
        Number.isFinite(this.audio.duration) && this.audio.duration > 0
          ? this.audio.duration
          : this.state.track?.duration || 0;
      const pos = Number.isFinite(this.audio.currentTime) ? this.audio.currentTime : 0;

      if (dur > 0 && pos <= dur) {
        navigator.mediaSession.setPositionState({
          duration: dur,
          playbackRate: this.audio.playbackRate || 1.0,
          position: pos,
        });
      }
    } catch {
      // ignore
    }
  }

  public getState(): GlobalAudioState {
    return { ...this.state };
  }

  public getAudioElement(): HTMLAudioElement {
    return this.audio;
  }

  public getCurrentTime(): number {
    return Number.isFinite(this.audio.currentTime) ? this.audio.currentTime : this.state.currentTime;
  }

  public subscribe(listener: AudioListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private updateState(partial: Partial<GlobalAudioState>) {
    this.state = { ...this.state, ...partial };
    this.listeners.forEach((l) => l(this.getState()));
  }

  private extractCleanArtist(artist: string): string {
    return (
      (artist || '')
        .replace(/\s*(?:作曲|作詞|編曲|feat\.|ft\.|with|prod\.).*$/i, '')
        .split(/[,、/]/)[0]
        .trim() || artist || ''
    );
  }

  private setAutoplayBlockedError(): void {
    const msg = isStoredJa()
      ? 'ブラウザの再生許可が必要です。再生ボタンをもう一度押してください。'
      : 'Browser autoplay policy blocked playback. Tap Play again to start audio.';
    this.updateState({
      isPlaying: false,
      isBuffering: false,
      error: msg,
      statusMessage: msg,
    });
  }

  private applyStartSeekListener(startAtSec: number, gen: number): void {
    if (startAtSec <= 0.5) return;
    const onLoaded = () => {
      this.audio.removeEventListener('loadedmetadata', onLoaded);
      if (gen !== this.playGeneration) return;
      try {
        if (Number.isFinite(this.audio.duration) && startAtSec < this.audio.duration - 1.5) {
          this.audio.currentTime = startAtSec;
        }
      } catch {
        // ignore
      }
    };
    this.audio.addEventListener('loadedmetadata', onLoaded);
  }

  /**
   * Optional Piped / Invidious fallback (only runs when explicitly selected via sourceSite === 'official-piped').
   * Runs Piped and Invidious in parallel with a tight 2.5s timeout so dead endpoints never block playback.
   */
  private async tryFullLengthFallback(
    track: MonochromeTrack,
    cleanArtist: string,
    startAtSec = 0,
    keepCurrentOnFailure = false,
    gen: number = this.playGeneration
  ): Promise<boolean> {
    if (gen !== this.playGeneration) return false;
    if (this.pendingTrack && this.pendingTrack.id !== track.id) return false;

    const settings = getMusicSettings();
    if (settings.sourceSite !== 'official-piped') {
      return false;
    }

    this.isSwitchingFallback = true;

    const expectedDur =
      this.activeExpectedDurationSec > 40
        ? this.activeExpectedDurationSec
        : track.duration &&
          track.duration > 40 &&
          (track.officialVerified === true || (track.duration !== 215 && track.duration !== 218))
        ? Math.round(track.duration)
        : 0;
    const query = `${track.title} ${cleanArtist}`.trim();
    const strictParam = settings.strictOfficialOnly ? '&strict=1' : '&strict=0';
    const durParam = expectedDur > 40 ? `&duration=${expectedDur}` : '';
    const candidates: Array<{
      endpoint: string;
      sourceKey: 'piped-official' | 'invidious-official';
      label: string;
      codec: string;
      bitrate: string;
    }> = [
      {
        endpoint: `/api/music/piped?q=${encodeURIComponent(query)}&title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(cleanArtist)}${strictParam}${durParam}`,
        sourceKey: 'piped-official',
        label: 'Piped',
        codec: 'Opus',
        bitrate: 'Opus',
      },
      {
        endpoint: `/api/music/invidious?q=${encodeURIComponent(query)}&title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(cleanArtist)}${strictParam}${durParam}`,
        sourceKey: 'invidious-official',
        label: 'Invidious',
        codec: 'AAC',
        bitrate: 'AAC',
      },
    ];

    try {
      const settled = await Promise.all(
        candidates.map(async (source) => {
          try {
            const res = await backendFetch(source.endpoint, {
              signal: AbortSignal.timeout(2500),
            });
            if (!res.ok) return null;
            const data = (await res.json()) as {
              url?: string;
              proxyUrl?: string;
              title?: string;
              artist?: string;
              durationSec?: number;
              duration?: number;
              instance?: string;
              officialVerified?: boolean;
            };
            return { source, data };
          } catch {
            return null;
          }
        })
      );

      for (const item of settled) {
        if (!item || gen !== this.playGeneration) continue;
        const { source, data } = item;
        const isVerified = data?.officialVerified === true;
        if (!isVerified && !settings.allowProvisionalPlayback) {
          continue;
        }
        const candTitle = String(data?.title || '').trim();
        const candArtist = String(data?.artist || '').trim();
        const metaDur =
          data?.durationSec && data.durationSec > 38
            ? Math.round(data.durationSec)
            : data?.duration && data.duration > 38
            ? Math.round(data.duration)
            : 0;
        if (candTitle) {
          if (
            settings.strictOfficialOnly &&
            (isUnofficialCoverOnly(`${candTitle} ${candArtist}`) ||
              isUnofficialTrackCandidate(`${candTitle} ${candArtist}`, track.title))
          ) {
            continue;
          }
          if (!doTrackVersionTagsMatch(track.title, candTitle)) continue;
          if (settings.strictOfficialOnly && !isStrictTitleMatch(track.title, candTitle)) continue;
        }
        if (settings.strictOfficialOnly && cleanArtist && candArtist && !isStrictArtistMatch(cleanArtist, candArtist)) {
          continue;
        }
        if (expectedDur > 40 && metaDur > 38 && Math.abs(metaDur - expectedDur) > 12) {
          continue;
        }

        const nativeHlsOk = canBrowserPlayHlsNatively();
        const urlsToTry = [data?.proxyUrl, data?.url]
          .filter(
            (u): u is string =>
              typeof u === 'string' &&
              u.length > 0 &&
              !isBackendReSearchAudioUrl(u) &&
              (!isHlsAudioUrl(u) || nativeHlsOk)
          )
          .map((u) => (u.startsWith('/') ? resolveBackendUrl(u) : u));

        for (const candidateUrl of urlsToTry) {
          if (gen !== this.playGeneration) return false;
          const verified = await this.loadAndVerifyAudioUrl(candidateUrl, startAtSec, gen, expectedDur);
          if (verified.reason === 'autoplay_blocked') return true;
          if (verified.reason === 'aborted') return false;
          if (!verified.ok) continue;

          const matchedDur =
            verified.actualDur > 38
              ? verified.actualDur
              : metaDur > 38
              ? metaDur
              : expectedDur;
          const expDur = expectedDur > 40 ? expectedDur : undefined;
          const providerNode = data?.instance || source.sourceKey;
          const verStatus: ActiveStreamVerificationInfo['verificationStatus'] = isVerified
            ? 'official-verified'
            : expDur && matchedDur > 38
            ? 'provisional-duration-match'
            : 'provisional-full-length';

          const streamInfo: ActiveStreamVerificationInfo = {
            source: source.sourceKey,
            sourceLabel: source.label,
            providerNode,
            qualityLabel: source.bitrate,
            codec: source.codec,
            officialVerified: isVerified,
            verificationStatus: verStatus,
            requestedTitle: track.title,
            requestedArtist: cleanArtist,
            matchedTitle: candTitle || track.title,
            matchedArtist: candArtist || cleanArtist,
            matchedDurationSec: matchedDur > 0 ? matchedDur : undefined,
            expectedDurationSec: expDur,
            durationDeltaSec:
              matchedDur > 0 && expDur ? Math.round(matchedDur - expDur) : undefined,
            resolvedAt: Date.now(),
            resolutionOrigin: 'server',
          };

          const activeTrack = this.state.track || track;
          const upgradedTrack: MonochromeTrack = {
            ...activeTrack,
            lyrics: activeTrack.lyrics?.length ? activeTrack.lyrics : track.lyrics,
            isPreview: false,
            isFullLengthStream: true,
            officialVerified: isVerified,
            duration: matchedDur,
            format: `${source.label} (${providerNode}) · ${source.bitrate}`,
            bitrate: source.bitrate,
          };

          const statusTagJa = isVerified
            ? '公式検証済み'
            : verStatus === 'provisional-duration-match'
            ? '未検証（実尺一致）'
            : '未検証（フル尺確認）';
          const statusTagEn = isVerified
            ? 'Official Verified'
            : verStatus === 'provisional-duration-match'
            ? 'Unverified (Duration Match)'
            : 'Unverified (Full-Length)';

          this.updateState({
            isPlaying: true,
            isBuffering: false,
            error: null,
            playbackFailure: null,
            activeStreamInfo: streamInfo,
            duration: matchedDur,
            track: upgradedTrack,
            statusMessage: isStoredJa()
              ? `${statusTagJa} (${source.label} · ${providerNode}): ${track.title}`
              : `${statusTagEn} (${source.label} · ${providerNode}): ${track.title}`,
          });
          this.syncMediaSessionMetadata(upgradedTrack);
          return true;
        }
      }
      if (!keepCurrentOnFailure && gen === this.playGeneration) {
        this.updateState({
          statusMessage: isStoredJa()
            ? `${track.title} — 一致する音源が見つかりませんでした`
            : `${track.title} — No matching stream found`,
        });
      }
      return false;
    } finally {
      this.isSwitchingFallback = false;
    }
  }

  private async loadAndVerifyAudioUrl(
    url: string,
    startAtSec: number,
    gen: number,
    expectedDurationSec: number
  ): Promise<{
    ok: boolean;
    actualDur: number;
    deltaSec?: number;
    durationMatchQuality?: 'tight' | 'acceptable' | 'unbounded';
    reason?:
      | 'preview'
      | 'duration_mismatch'
      | 'autoplay_blocked'
      | 'aborted'
      | 'unsupported_hls'
      | 'play_error';
  }> {
    if (isHlsAudioUrl(url) && !canBrowserPlayHlsNatively()) {
      return { ok: false, actualDur: 0, reason: 'unsupported_hls' };
    }
    this.isVerifyingStream = true;
    const prevMuted = this.state.isMuted;
    const strictMode = getMusicSettings().strictOfficialOnly;
    try {
      // Mute while verifying actual loaded duration so a wrong track never plays audibly before rejection
      this.audio.muted = true;
      this.audio.src = url;
      this.applyStartSeekListener(startAtSec, gen);
      try {
        this.playPromise = this.audio.play();
        await this.playPromise;
      } catch (firstPlayErr: unknown) {
        const firstName = (firstPlayErr as Error)?.name;
        if (firstName === 'NotAllowedError' || firstName === 'AbortError' || gen !== this.playGeneration) {
          throw firstPlayErr;
        }
        // Retry once without anonymous crossOrigin if WebAudio graph is not yet locked to this element
        if (!this.graphConnected && this.audio.crossOrigin) {
          this.audio.removeAttribute('crossorigin');
          this.audio.src = url;
          this.audio.load();
          this.applyStartSeekListener(startAtSec, gen);
          this.playPromise = this.audio.play();
          await this.playPromise;
        } else {
          throw firstPlayErr;
        }
      }
      this.playPromise = null;

      if (gen !== this.playGeneration) {
        this.audio.muted = prevMuted;
        return { ok: false, actualDur: 0, reason: 'aborted' };
      }

      // Wait briefly for real stream duration metadata if not immediately available
      let actualDur =
        Number.isFinite(this.audio.duration) && this.audio.duration > 0
          ? Math.round(this.audio.duration)
          : 0;
      if (actualDur <= 0) {
        actualDur = await new Promise<number>((resolve) => {
          let settled = false;
          const finish = (val: number) => {
            if (settled) return;
            settled = true;
            this.audio.removeEventListener('loadedmetadata', onMeta);
            this.audio.removeEventListener('durationchange', onMeta);
            this.audio.removeEventListener('error', onErr);
            window.clearTimeout(timer);
            resolve(val);
          };
          const onMeta = () => {
            if (Number.isFinite(this.audio.duration) && this.audio.duration > 0) {
              finish(Math.round(this.audio.duration));
            }
          };
          const onErr = () => finish(0);
          const timer = window.setTimeout(() => {
            const d =
              Number.isFinite(this.audio.duration) && this.audio.duration > 0
                ? Math.round(this.audio.duration)
                : 0;
            finish(d);
          }, 1800);
          this.audio.addEventListener('loadedmetadata', onMeta);
          this.audio.addEventListener('durationchange', onMeta);
          this.audio.addEventListener('error', onErr);
        });
      }

      if (gen !== this.playGeneration) {
        this.audio.muted = prevMuted;
        return { ok: false, actualDur: 0, reason: 'aborted' };
      }

      // Reject 30s preview streams (<=38s when expected >40s or unknown)
      if (actualDur > 5 && actualDur <= 38 && (expectedDurationSec > 40 || expectedDurationSec <= 0)) {
        try {
          this.audio.pause();
          this.audio.src = '';
        } catch {
          // ignore
        }
        this.audio.muted = prevMuted;
        return { ok: false, actualDur, reason: 'preview' };
      }

      // Post-playback actual duration gate:
      // - In strictOfficialOnly mode: >12s mismatch rejected
      // - In reliability-first mode: only reject gross mismatches (>45s) so remasters/radio edits still play
      let deltaSec: number | undefined;
      let durationMatchQuality: 'tight' | 'acceptable' | 'unbounded' = 'unbounded';
      if (expectedDurationSec > 40 && actualDur > 38) {
        deltaSec = Math.round(actualDur - expectedDurationSec);
        const absDelta = Math.abs(deltaSec);
        const maxAllowedDelta = strictMode ? 12 : 45;
        if (absDelta > maxAllowedDelta) {
          try {
            this.audio.pause();
            this.audio.src = '';
          } catch {
            // ignore
          }
          this.audio.muted = prevMuted;
          return { ok: false, actualDur, deltaSec, reason: 'duration_mismatch' };
        }
        durationMatchQuality = absDelta <= 4 ? 'tight' : 'acceptable';
      }

      // Verification passed: restore user audio volume/mute state via DSP-aware volume helper
      this.audio.muted = this.state.isMuted;
      this.applyEffectiveAudioVolume();
      return { ok: true, actualDur, deltaSec, durationMatchQuality };
    } catch (err: unknown) {
      this.playPromise = null;
      this.audio.muted = prevMuted;
      const errName = (err as Error)?.name;
      if (errName === 'NotAllowedError') {
        if (gen === this.playGeneration) this.setAutoplayBlockedError();
        return { ok: false, actualDur: 0, reason: 'autoplay_blocked' };
      }
      if (errName === 'AbortError' || gen !== this.playGeneration) {
        return { ok: false, actualDur: 0, reason: 'aborted' };
      }
      return { ok: false, actualDur: 0, reason: 'play_error' };
    } finally {
      this.isVerifyingStream = false;
    }
  }

  public clearPlaybackFailure(): void {
    this.updateState({ playbackFailure: null, error: null });
  }

  public async retryCurrentTrack(forceRefresh = true): Promise<void> {
    const target = this.state.track || this.pendingTrack;
    if (!target) return;
    await this.playTrack(target, 0, { forceRefresh });
  }

  public async playTrack(
    track: MonochromeTrack,
    startAtSec = 0,
    options?: { forceRefresh?: boolean }
  ): Promise<void> {
    const gen = ++this.playGeneration;
    const forceRefresh = Boolean(options?.forceRefresh);
    this.clearStalledTimer();
    this.pendingTrack = track;
    this.fallbackAttemptedForTrackId = null;
    this.runtimeFallbackUsedForTrackId = null;

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('glassium-media-focus', { detail: { source: 'music' } })
      );
    }
    if (this.state.dolbyAtmosEnabled || this.state.eqEnabled || this.graphConnected) {
      this.ensureDolbyAtmosGraph();
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }

    const settings = getMusicSettings();
    const cleanArtist = this.extractCleanArtist(track.artist);
    const idSource = detectTrackIdSource(track);
    const confirmedTidalId = extractTidalTrackId({ ...track, idSource });

    if (!this.cachedCapability) {
      void this.probeDeviceAudioCapability().then((cap) => {
        this.atmosFallbackUsed = Boolean(
          (track.qualityTier === 'DOLBY ATMOS' || this.state.dolbyAtmosEnabled) &&
            cap &&
            !cap.supportsAtmosEac3
        );
      });
    } else {
      this.atmosFallbackUsed = Boolean(
        (track.qualityTier === 'DOLBY ATMOS' || this.state.dolbyAtmosEnabled) &&
          !this.cachedCapability.supportsAtmosEac3
      );
    }

    this.cancelFadeRamp();
    try {
      this.audio.pause();
    } catch {
      // ignore
    }
    if (this.state.djFadeConfig.enabled && this.state.djFadeConfig.fadeInSec > 0) {
      this.pendingFadeInOnPlay = true;
      this.fadeMultiplier = 0.02;
    } else {
      this.pendingFadeInOnPlay = false;
      this.fadeMultiplier = 1.0;
    }
    this.applyEffectiveAudioVolume();
    this.audio.playbackRate = this.state.playbackRate;

    const rawTrackDur = track.duration && track.duration > 0 ? Math.round(track.duration) : 0;
    const isFabricatedDur = track.officialVerified !== true && (rawTrackDur === 215 || rawTrackDur === 218);
    const trackDurInitial = isFabricatedDur ? 0 : rawTrackDur;
    this.activeExpectedDurationSec = trackDurInitial;

    this.updateState({
      track: { ...track, idSource },
      currentTime: startAtSec,
      duration: trackDurInitial,
      isPlaying: false,
      isBuffering: true,
      error: null,
      playbackFailure: null,
      activeStreamInfo: null,
      statusMessage: isStoredJa()
        ? `公式音源を3軸照合中（タイトル・アーティスト・曲長）: ${track.title} — ${cleanArtist}`
        : `Verifying official track (Title, Artist, Duration): ${track.title} — ${cleanArtist}`,
    });

    this.syncMediaSessionMetadata(track);

    // 0. Fast path: Local WAV/Blob/Data URL (GarageBand export or offline file)
    const localBlobOrDataUrl =
      typeof track.audioUrl === 'string' && /^(data:audio\/|blob:)/i.test(track.audioUrl)
        ? track.audioUrl
        : typeof track.sourceUrl === 'string' && /^(data:audio\/|blob:)/i.test(track.sourceUrl)
        ? track.sourceUrl
        : null;

    if (localBlobOrDataUrl) {
      try {
        this.audio.src = localBlobOrDataUrl;
        this.applyStartSeekListener(startAtSec, gen);
        this.playPromise = this.audio.play();
        await this.playPromise;
        this.playPromise = null;
        if (gen === this.playGeneration) {
          const loadedDur = Number.isFinite(this.audio.duration) ? Math.round(this.audio.duration) : trackDurInitial;
          const localInfo: ActiveStreamVerificationInfo = {
            source: 'local',
            sourceLabel: isStoredJa() ? 'ローカル音源' : 'Local Audio',
            providerNode: 'local-file',
            qualityLabel: track.format || 'Local Audio',
            codec: 'LOCAL',
            officialVerified: true,
            requestedTitle: track.title,
            requestedArtist: cleanArtist,
            matchedTitle: track.title,
            matchedArtist: cleanArtist,
            matchedDurationSec: loadedDur > 0 ? loadedDur : undefined,
            expectedDurationSec: trackDurInitial > 0 ? trackDurInitial : undefined,
            durationDeltaSec: 0,
            resolvedAt: Date.now(),
            resolutionOrigin: 'local',
          };
          this.updateState({
            isPlaying: true,
            isBuffering: false,
            error: null,
            playbackFailure: null,
            duration: loadedDur,
            activeStreamInfo: localInfo,
            statusMessage: isStoredJa()
              ? `ローカル音源を再生中: ${track.title}`
              : `Playing local audio: ${track.title}`,
          });
        }
        return;
      } catch (errLocal: unknown) {
        this.playPromise = null;
        if ((errLocal as Error)?.name === 'NotAllowedError') {
          if (gen === this.playGeneration) this.setAutoplayBlockedError();
          return;
        }
        if (gen !== this.playGeneration) return;
      }
    }

    // 0.5. Strict official-only front-door guard against cover/karaoke/fanmade catalog entries
    // (Allows explicitly selected official Live/Remix/Acoustic editions to proceed to strict version-tag verification)
    if (
      settings.strictOfficialOnly &&
      isUnofficialCoverOnly(`${track.title} ${track.album || ''}`) &&
      track.officialVerified !== true
    ) {
      const failure: PlaybackFailureInfo = {
        trackId: track.id,
        trackTitle: track.title,
        trackArtist: cleanArtist,
        reasonCode: 'unofficial_blocked',
        messageJa: `「${track.title}」はカバー・カラオケ等の非公式キーワードを含むため再生を中止しました。`,
        messageEn: `Playback stopped: "${track.title}" contains cover or unofficial variant keywords.`,
        attemptedSources: [
          {
            source: '公式照合フィルター',
            status: 'no_match',
            detail: 'カバー・非公式バリエーションのキーワードを検出',
          },
        ],
        failedAt: Date.now(),
      };
      this.audio.src = '';
      this.updateState({
        isPlaying: false,
        isBuffering: false,
        error: isStoredJa() ? failure.messageJa : failure.messageEn,
        playbackFailure: failure,
        activeStreamInfo: null,
        statusMessage: isStoredJa() ? failure.messageJa : failure.messageEn,
      });
      return;
    }

    const attemptedCollector: AttemptedSourceEntry[] = [];
    let lastDurationMismatch: {
      actualDur: number;
      expectedDur: number;
      deltaSec: number;
      sourceLabel: string;
      isPreview?: boolean;
    } | null = null;
    let sawUnsupportedHls = false;

    // 1. Confirmed direct HTTPS stream URL ONLY if non-preview, non-re-search, non-unplayable-HLS, and verified
    const directConfirmedAudioUrl =
      typeof track.audioUrl === 'string' &&
      /^https:\/\//i.test(track.audioUrl) &&
      !isBackendReSearchAudioUrl(track.audioUrl) &&
      !track.isPreview &&
      track.officialVerified === true &&
      (!isHlsAudioUrl(track.audioUrl, track.format) || canBrowserPlayHlsNatively())
        ? track.audioUrl
        : null;

    if (directConfirmedAudioUrl && gen === this.playGeneration) {
      const check = await this.loadAndVerifyAudioUrl(
        directConfirmedAudioUrl,
        startAtSec,
        gen,
        trackDurInitial
      );
      if (check.reason === 'autoplay_blocked' || check.reason === 'aborted') return;
      if (check.ok) {
        const realDur = check.actualDur > 38 ? check.actualDur : trackDurInitial;
        const streamInfo: ActiveStreamVerificationInfo = {
          source: 'official-studio',
          sourceLabel: isStoredJa() ? '確定直リンク音源' : 'Confirmed Direct Stream',
          providerNode: new URL(directConfirmedAudioUrl).hostname,
          qualityLabel: track.bitrate || 'Standard Audio',
          codec: track.format || 'Audio',
          officialVerified: true,
          verificationStatus: 'official-verified',
          requestedTitle: track.title,
          requestedArtist: cleanArtist,
          matchedTitle: track.title,
          matchedArtist: cleanArtist,
          matchedDurationSec: realDur > 0 ? realDur : undefined,
          expectedDurationSec: trackDurInitial > 0 ? trackDurInitial : undefined,
          durationDeltaSec:
            realDur > 0 && trackDurInitial > 0 ? Math.round(realDur - trackDurInitial) : 0,
          resolvedAt: Date.now(),
          resolutionOrigin: 'browser-direct',
          attemptedSources: [
            { source: '確定直リンク', status: 'ok', detail: new URL(directConfirmedAudioUrl).hostname },
          ],
        };
        const activeTrack = this.state.track || track;
        this.updateState({
          isPlaying: true,
          isBuffering: false,
          duration: realDur,
          error: null,
          playbackFailure: null,
          activeStreamInfo: streamInfo,
          track: { ...activeTrack, isPreview: false, isFullLengthStream: true, officialVerified: true },
          statusMessage: isStoredJa()
            ? `公式検証済み (${streamInfo.providerNode}): ${track.title}`
            : `Official Verified (${streamInfo.providerNode}): ${track.title}`,
        });
        return;
      } else if (check.reason === 'duration_mismatch' || check.reason === 'preview') {
        lastDurationMismatch = {
          actualDur: check.actualDur,
          expectedDur: trackDurInitial,
          deltaSec: check.deltaSec || 0,
          sourceLabel: '確定直リンク',
          isPreview: check.reason === 'preview',
        };
        attemptedCollector.push({
          source: '確定直リンク',
          status: 'no_match',
          detail:
            check.reason === 'preview'
              ? `プレビュー音源（${check.actualDur}秒）のため除外`
              : `実尺不一致 (${check.actualDur}秒 vs 期待 ${trackDurInitial}秒) のため停止`,
        });
      }
    }

    // 2. PARALLEL IDENTITY-RANKED RESOLUTION WITH OVERALL TIMEOUT BUDGET (~6s)
    // - Runs LRCLIB expected-duration hint (when duration unknown), backend /api/music/info,
    //   and optional user-configured custom Tidal nodes IN PARALLEL (zero requests to dead public pools!).
    const hasCustomTidal = settings.customTidalProxies.length > 0;
    const resolutionAbort = new AbortController();
    const budgetTimer = window.setTimeout(() => resolutionAbort.abort(), 15000);

    const durationHintPromise: Promise<number> =
      trackDurInitial > 40
        ? Promise.resolve(trackDurInitial)
        : Promise.race([
            fetchLrclibDurationHint(track.title, cleanArtist)
              .then((d) => (d && d > 40 ? Math.round(d) : 0))
              .catch(() => 0),
            new Promise<number>((r) => setTimeout(() => r(0), 1200)),
          ]);

    const customTidalPromise =
      hasCustomTidal && settings.sourceSite !== 'official-piped'
        ? Promise.race([
            resolveClientTidalProxyStream(track.title, cleanArtist, settings, {
              tidalId: confirmedTidalId || undefined,
              expectedDuration: trackDurInitial || undefined,
              forceRefresh,
              mode: confirmedTidalId ? 'auto' : 'search-only',
            }).catch(() => null),
            new Promise<null>((r) => setTimeout(() => r(null), 3500)),
          ])
        : Promise.resolve(null);

    const backendInfoPromise =
      settings.sourceSite !== 'tidal-strict'
        ? resolveVerifiedOfficialStream({
            trackId: track.id,
            title: track.title,
            artist: cleanArtist,
            monoTrackId: confirmedTidalId || undefined,
            duration: trackDurInitial || undefined,
            idSource,
            forceRefresh,
            signal: resolutionAbort.signal,
          })
        : Promise.resolve(null);

    const [hintedDur, customTidalRes, serverRes] = await Promise.all([
      durationHintPromise,
      customTidalPromise,
      backendInfoPromise,
    ]);
    window.clearTimeout(budgetTimer);
    if (gen !== this.playGeneration) return;

    const resolvedDurationHint =
      trackDurInitial > 40
        ? trackDurInitial
        : hintedDur > 40
        ? hintedDur
        : serverRes && serverRes.ok && serverRes.stream.expectedDurationSec && serverRes.stream.expectedDurationSec > 40
        ? Math.round(serverRes.stream.expectedDurationSec)
        : 0;
    this.activeExpectedDurationSec = resolvedDurationHint;

    interface RankedPlaybackCandidate {
      urls: string[];
      source: ActiveStreamVerificationInfo['source'];
      sourceLabel: string;
      providerNode: string;
      qualityLabel: string;
      codec: string;
      bitrateKbps?: number;
      officialVerified: boolean;
      matchedTitle: string;
      matchedArtist: string;
      metaDurationSec?: number;
      expectedDurationSec?: number;
      resolutionOrigin: 'server' | 'browser-direct';
      formatText: string;
      attemptedSources?: AttemptedSourceEntry[];
      rankScore: number;
    }

    const candidates: RankedPlaybackCandidate[] = [];
    let backendFailure: PlaybackFailureInfo | null = null;

    if (customTidalRes?.audioUrl) {
      const canUse =
        customTidalRes.officialVerified || settings.allowProvisionalPlayback;
      if (canUse) {
        const metaDur = customTidalRes.resolvedDuration;
        const delta =
          resolvedDurationHint > 40 && metaDur && metaDur > 38
            ? Math.abs(metaDur - resolvedDurationHint)
            : 999;
        const rankScore =
          (customTidalRes.officialVerified ? 200 : 100) +
          (delta <= 4 ? 50 : delta <= 12 ? 20 : 0);
        candidates.push({
          urls: [customTidalRes.audioUrl],
          source: 'tidal-proxy',
          sourceLabel:
            customTidalRes.resolutionKind === 'direct-id'
              ? 'Custom Tidal (確定ID)'
              : 'Custom Tidal',
          providerNode: customTidalRes.providerNode,
          qualityLabel: customTidalRes.qualityLabel,
          codec: customTidalRes.codec,
          bitrateKbps: customTidalRes.bitrateKbps,
          officialVerified: customTidalRes.officialVerified,
          matchedTitle: customTidalRes.matchedTitle,
          matchedArtist: customTidalRes.matchedArtist,
          metaDurationSec: metaDur,
          expectedDurationSec: resolvedDurationHint > 40 ? resolvedDurationHint : undefined,
          resolutionOrigin: 'browser-direct',
          formatText: `Custom Tidal (${customTidalRes.providerNode}) · ${customTidalRes.qualityLabel}`,
          rankScore,
        });
      }
    } else if (hasCustomTidal && settings.sourceSite !== 'official-piped') {
      attemptedCollector.push({
        source: 'Custom Tidal',
        status: 'no_match',
        detail: '設定済みカスタムノードで一致候補なし／到達不可',
      });
    }

    if (serverRes) {
      if (serverRes.ok) {
        const s = serverRes.stream;
        const nativeHlsOk = canBrowserPlayHlsNatively();
        const rawUrls = [
          s.proxyAudioUrl ? resolveBackendUrl(s.proxyAudioUrl) : '',
          s.audioUrl && /^https:\/\//i.test(s.audioUrl) && !isBackendReSearchAudioUrl(s.audioUrl)
            ? s.audioUrl
            : '',
        ].filter(Boolean);
        const usableUrls = rawUrls.filter((u) => !isHlsAudioUrl(u, s.format, s.codec) || nativeHlsOk);

        if (usableUrls.length === 0 && rawUrls.length > 0) {
          sawUnsupportedHls = true;
          attemptedCollector.push({
            source: s.sourceLabel,
            status: 'skipped',
            detail: 'HLS (m3u8) 形式のためブラウザ直接再生不可',
          });
        } else if (usableUrls.length > 0) {
          const metaDur = s.matchedDurationSec;
          const expRef = s.expectedDurationSec && s.expectedDurationSec > 40 ? s.expectedDurationSec : resolvedDurationHint;
          const delta =
            expRef > 40 && metaDur && metaDur > 38 ? Math.abs(metaDur - expRef) : 999;
          const rankScore =
            (s.officialVerified ? 210 : 110) +
            (delta <= 4 ? 50 : delta <= 12 ? 20 : 0);
          candidates.push({
            urls: usableUrls,
            source: s.source,
            sourceLabel: s.sourceLabel,
            providerNode: s.providerNode,
            qualityLabel: s.bitrate,
            codec: s.codec,
            bitrateKbps: s.br,
            officialVerified: s.officialVerified,
            matchedTitle: s.matchedTitle,
            matchedArtist: s.matchedArtist,
            metaDurationSec: metaDur,
            expectedDurationSec: expRef > 40 ? expRef : undefined,
            resolutionOrigin: 'server',
            formatText: s.format,
            attemptedSources: s.attemptedSources,
            rankScore,
          });
        }
      } else {
        backendFailure = serverRes.failure;
        if (serverRes.failure.reasonCode === 'unsupported_hls') {
          sawUnsupportedHls = true;
        }
        if (serverRes.failure.reasonCode === 'duration_mismatch' && serverRes.failure.actualDurationSec) {
          lastDurationMismatch = {
            actualDur: serverRes.failure.actualDurationSec,
            expectedDur: serverRes.failure.expectedDurationSec || resolvedDurationHint,
            deltaSec:
              serverRes.failure.actualDurationSec -
              (serverRes.failure.expectedDurationSec || resolvedDurationHint),
            sourceLabel: 'バックエンド (/api/music/info)',
            isPreview: serverRes.failure.actualDurationSec <= 38,
          };
        }
        attemptedCollector.push(...serverRes.failure.attemptedSources);
      }
    }

    // Sort candidates strictly by identity rank (officialVerified > provisional, ±4s > ±12s)
    candidates.sort((a, b) => b.rankScore - a.rankScore);

    // 3. MUTE + REAL-DURATION VERIFICATION GATE
    // Verify each ranked candidate before unmuting; prioritize ±4s match and reject >12s mismatch or <=38s preview.
    for (const cand of candidates) {
      if (gen !== this.playGeneration) return;
      const expRef = cand.expectedDurationSec || resolvedDurationHint;

      for (const streamUrl of cand.urls) {
        if (gen !== this.playGeneration) return;
        const check = await this.loadAndVerifyAudioUrl(streamUrl, startAtSec, gen, expRef);
        if (check.reason === 'autoplay_blocked' || check.reason === 'aborted') return;

        if (!check.ok) {
          if (check.reason === 'unsupported_hls') {
            sawUnsupportedHls = true;
            attemptedCollector.push({
              source: `${cand.sourceLabel} (${cand.providerNode})`,
              status: 'skipped',
              detail: 'HLS (m3u8) 形式はChrome直接再生不可のため除外',
            });
          } else if (check.reason === 'preview') {
            lastDurationMismatch = {
              actualDur: check.actualDur,
              expectedDur: expRef,
              deltaSec: expRef > 40 ? check.actualDur - expRef : 0,
              sourceLabel: `${cand.sourceLabel} (${cand.providerNode})`,
              isPreview: true,
            };
            attemptedCollector.push({
              source: `${cand.sourceLabel} (${cand.providerNode})`,
              status: 'no_match',
              detail: `30秒プレビュー音源（実測 ${check.actualDur}秒）のため棄却`,
            });
          } else if (check.reason === 'duration_mismatch') {
            lastDurationMismatch = {
              actualDur: check.actualDur,
              expectedDur: expRef,
              deltaSec: check.deltaSec || 0,
              sourceLabel: `${cand.sourceLabel} (${cand.providerNode})`,
            };
            attemptedCollector.push({
              source: `${cand.sourceLabel} (${cand.providerNode})`,
              status: 'no_match',
              detail: `実尺不一致（期待 ${expRef}秒 / 実測 ${check.actualDur}秒・差 ${Math.abs(check.deltaSec || 0)}秒）のため棄却`,
            });
          } else {
            attemptedCollector.push({
              source: `${cand.sourceLabel} (${cand.providerNode})`,
              status: 'unreachable',
              detail: 'ストリーム再生の開始に失敗',
            });
          }
          continue;
        }

        const realDur =
          check.actualDur > 38
            ? check.actualDur
            : cand.metaDurationSec && cand.metaDurationSec > 38
            ? cand.metaDurationSec
            : expRef;

        // NEVER forge officialVerified: true! Keep true ONLY if source genuinely provided verified metadata.
        const isOfficiallyVerified = cand.officialVerified === true;
        const hasDurationMatch =
          expRef > 40 && check.actualDur > 38 && Math.abs(check.actualDur - expRef) <= 12;
        const verificationStatus: ActiveStreamVerificationInfo['verificationStatus'] =
          isOfficiallyVerified
            ? 'official-verified'
            : hasDurationMatch
            ? 'provisional-duration-match'
            : 'provisional-full-length';

        const deltaSec =
          realDur > 0 && expRef > 0 ? Math.round(realDur - expRef) : undefined;

        const streamInfo: ActiveStreamVerificationInfo = {
          source: cand.source,
          sourceLabel: cand.sourceLabel,
          providerNode: cand.providerNode,
          qualityLabel: cand.qualityLabel,
          codec: cand.codec,
          bitrateKbps: cand.bitrateKbps,
          officialVerified: isOfficiallyVerified,
          verificationStatus,
          requestedTitle: track.title,
          requestedArtist: cleanArtist,
          matchedTitle: cand.matchedTitle,
          matchedArtist: cand.matchedArtist,
          matchedDurationSec: check.actualDur > 38 ? check.actualDur : cand.metaDurationSec,
          expectedDurationSec: expRef > 40 ? expRef : undefined,
          durationDeltaSec: deltaSec,
          resolvedAt: Date.now(),
          resolutionOrigin: cand.resolutionOrigin,
          attemptedSources: [
            ...attemptedCollector,
            ...(cand.attemptedSources || []),
            {
              source: cand.sourceLabel,
              status: 'ok',
              detail: isOfficiallyVerified
                ? `公式検証済み · ${cand.providerNode}`
                : hasDurationMatch
                ? `未検証（実尺一致 ${deltaSec !== undefined ? `${deltaSec >= 0 ? '+' : ''}${deltaSec}s` : ''}） · ${cand.providerNode}`
                : `未検証（フル尺確認 ${realDur}s） · ${cand.providerNode}`,
            },
          ],
        };

        const activeTrack = this.state.track || track;
        const statusTagJa = isOfficiallyVerified
          ? '公式検証済み'
          : hasDurationMatch
          ? '未検証（実尺一致）'
          : '未検証（フル尺確認）';
        const statusTagEn = isOfficiallyVerified
          ? 'Official Verified'
          : hasDurationMatch
          ? 'Unverified (Duration Match)'
          : 'Unverified (Full-Length)';

        this.updateState({
          isPlaying: true,
          isBuffering: false,
          duration: realDur,
          error: null,
          playbackFailure: null,
          activeStreamInfo: streamInfo,
          track: {
            ...activeTrack,
            isPreview: false,
            isFullLengthStream: true,
            officialVerified: isOfficiallyVerified,
            format: cand.formatText,
            bitrate: cand.qualityLabel,
          },
          statusMessage: isStoredJa()
            ? `${statusTagJa} (${cand.sourceLabel}): ${track.title}`
            : `${statusTagEn} (${cand.sourceLabel}): ${track.title}`,
        });
        return;
      }
    }

    // 4. Optional Piped/Invidious fallback ONLY when user explicitly chose 'official-piped'
    if (settings.sourceSite === 'official-piped' && gen === this.playGeneration) {
      const pipedOk = await this.tryFullLengthFallback(track, cleanArtist, startAtSec, false, gen);
      if (pipedOk || gen !== this.playGeneration) return;
      attemptedCollector.push({
        source: 'Piped / Invidious',
        status: 'unreachable',
        detail: '一致候補なし／エンドポイント到達不可',
      });
    }

    // 5. DISTINCT FAILURE REPORTING (never play wrong versions or 30s previews; fast deterministic stop)
    if (gen === this.playGeneration) {
      try {
        this.audio.pause();
        this.audio.src = '';
      } catch {
        // ignore
      }

      let failure: PlaybackFailureInfo;
      if (lastDurationMismatch) {
        failure = {
          trackId: track.id,
          trackTitle: track.title,
          trackArtist: cleanArtist,
          reasonCode: 'duration_mismatch',
          messageJa: lastDurationMismatch.isPreview
            ? `実尺不一致：プレビュー音源（実測 ${lastDurationMismatch.actualDur}秒${lastDurationMismatch.expectedDur > 40 ? ` / 期待 ${lastDurationMismatch.expectedDur}秒` : ''}）を検出したため再生を中止しました。`
            : `実尺不一致：期待尺 ${lastDurationMismatch.expectedDur}秒 に対し実測 ${lastDurationMismatch.actualDur}秒（差 ${Math.abs(lastDurationMismatch.deltaSec)}秒 > 12秒）のため、別曲・別バージョンとして再生を中止しました。`,
          messageEn: lastDurationMismatch.isPreview
            ? `Duration mismatch: rejected preview stream (${lastDurationMismatch.actualDur}s${lastDurationMismatch.expectedDur > 40 ? ` vs expected ${lastDurationMismatch.expectedDur}s` : ''}).`
            : `Duration mismatch: expected ${lastDurationMismatch.expectedDur}s, measured ${lastDurationMismatch.actualDur}s (delta ${Math.abs(lastDurationMismatch.deltaSec)}s > 12s).`,
          expectedDurationSec:
            lastDurationMismatch.expectedDur > 40 ? lastDurationMismatch.expectedDur : undefined,
          actualDurationSec: lastDurationMismatch.actualDur,
          attemptedSources: attemptedCollector,
          failedAt: Date.now(),
        };
      } else if (backendFailure?.reasonCode === 'no_verification_metadata') {
        failure = {
          ...backendFailure,
          attemptedSources: attemptedCollector.length > 0 ? attemptedCollector : backendFailure.attemptedSources,
        };
      } else if (sawUnsupportedHls) {
        failure = {
          trackId: track.id,
          trackTitle: track.title,
          trackArtist: cleanArtist,
          reasonCode: 'unsupported_hls',
          messageJa:
            'HLS (m3u8) ストリーム形式のみ取得されたため、このブラウザでは直接再生できません。別ソースまたは再試行をお試しください。',
          messageEn:
            'Only an HLS (.m3u8) stream was returned, which cannot play directly in this browser. Try another source or retry.',
          expectedDurationSec: resolvedDurationHint > 40 ? resolvedDurationHint : undefined,
          attemptedSources: attemptedCollector,
          failedAt: Date.now(),
        };
      } else if (backendFailure) {
        failure = {
          ...backendFailure,
          attemptedSources: attemptedCollector.length > 0 ? attemptedCollector : backendFailure.attemptedSources,
        };
      } else if (settings.sourceSite === 'tidal-strict' && !hasCustomTidal) {
        failure = {
          trackId: track.id,
          trackTitle: track.title,
          trackArtist: cleanArtist,
          reasonCode: 'all_sources_failed',
          messageJa:
            '全ソース到達不可：「カスタム Tidal ノード専用」が選択されていますが、カスタムノードが未設定です。設定で「自動」へ戻すかノードを追加してください。',
          messageEn:
            'All sources unreachable: Custom Tidal Only is selected, but no custom Tidal node is configured.',
          expectedDurationSec: resolvedDurationHint > 40 ? resolvedDurationHint : undefined,
          attemptedSources: attemptedCollector,
          failedAt: Date.now(),
        };
      } else {
        failure = {
          trackId: track.id,
          trackTitle: track.title,
          trackArtist: cleanArtist,
          reasonCode: 'all_sources_failed',
          messageJa: `全ソース到達不可：利用可能な音源ソースから再生可能なフル尺ストリームを取得できませんでした（${track.title}）。`,
          messageEn: `All sources unreachable: could not obtain a playable full-length stream for "${track.title}".`,
          expectedDurationSec: resolvedDurationHint > 40 ? resolvedDurationHint : undefined,
          attemptedSources: attemptedCollector,
          failedAt: Date.now(),
        };
      }

      this.updateState({
        isPlaying: false,
        isBuffering: false,
        error: isStoredJa() ? failure.messageJa : failure.messageEn,
        playbackFailure: failure,
        activeStreamInfo: null,
        statusMessage: isStoredJa() ? failure.messageJa : failure.messageEn,
      });
    }
  }

  public async togglePlay(): Promise<void> {
    if (this.state.isPlaying) {
      this.pause();
    } else {
      if (this.state.track) {
        await this.resume();
      }
    }
  }

  public pause(): void {
    const dj = this.state.djFadeConfig;
    this.playPromise = null;
    if (dj.enabled && dj.softPause && !this.audio.paused && this.state.isPlaying) {
      this.updateState({ isPlaying: false });
      this.startFadeRamp(this.fadeMultiplier, 0.0, 240, 'pause-out', () => {
        if (!this.state.isPlaying) {
          try {
            this.audio.pause();
          } catch {
            // ignore
          }
        }
      });
      return;
    }
    this.cancelFadeRamp();
    try {
      this.audio.pause();
    } catch {
      // ignore
    }
    this.updateState({ isPlaying: false });
  }

  public async resume(): Promise<void> {
    if (!this.state.track) return;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('glassium-media-focus', { detail: { source: 'music' } })
      );
    }
    if (this.state.dolbyAtmosEnabled || this.graphConnected) {
      this.ensureDolbyAtmosGraph();
    }
    this.cancelFadeRamp();
    if (!this.audio.src) {
      await this.playTrack(this.state.track, this.state.currentTime);
      return;
    }
    const dj = this.state.djFadeConfig;
    if (dj.enabled && dj.softPause) {
      this.fadeMultiplier = Math.min(this.fadeMultiplier, 0.06);
      this.applyEffectiveAudioVolume();
    } else {
      this.fadeMultiplier = 1.0;
      this.applyEffectiveAudioVolume();
    }
    try {
      this.playPromise = this.audio.play();
      await this.playPromise;
      this.playPromise = null;
      if (dj.enabled && dj.softPause) {
        this.startFadeRamp(this.fadeMultiplier, 1.0, 280, 'in');
      }
      this.updateState({
        isPlaying: true,
        isBuffering: false,
        error: null,
      });
    } catch {
      this.playPromise = null;
      await this.playTrack(this.state.track, this.state.currentTime);
    }
  }

  public seek(seconds: number): void {
    const dur = this.getEffectiveDuration();
    if (dur <= 0) return;
    const clamped = Math.max(0, Math.min(dur, seconds));
    if (Number.isFinite(clamped)) {
      if (this.fadeTargetMode === 'in') {
        this.cancelFadeRamp();
      }
      const dj = this.state.djFadeConfig;
      const inOutroZone =
        dj.enabled &&
        dj.fadeOutSec > 0 &&
        dur > dj.fadeOutSec + 2.5 &&
        dur - clamped <= dj.fadeOutSec;
      if (!inOutroZone && this.fadeTargetMode !== 'pause-out') {
        this.fadeMultiplier = 1.0;
        this.applyEffectiveAudioVolume();
      }
      try {
        this.audio.currentTime = clamped;
      } catch {
        // ignore if audio not seekable yet
      }
      this.updateState({ currentTime: clamped, duration: dur });
      this.updateMediaPositionState();
    }
  }

  public seekByRatio(ratio0to1: number): number {
    const dur = this.getEffectiveDuration();
    if (dur <= 0) return 0;
    const clampedRatio = Math.max(0, Math.min(1, ratio0to1));
    const targetSec = clampedRatio * dur;
    this.seek(targetSec);
    return targetSec;
  }

  public setVolume(vol: number): void {
    const clamped = Math.max(0, Math.min(1, vol));
    this.state = { ...this.state, volume: clamped };
    this.applyEffectiveAudioVolume();
    if (this.dspPrefs.pauseOnMute && clamped <= 0.001 && this.state.isPlaying) {
      this.pause();
    }
    this.updateState({ volume: clamped });
  }

  public setMuted(muted: boolean): void {
    this.state = { ...this.state, isMuted: muted };
    this.applyEffectiveAudioVolume();
    if (this.dspPrefs.pauseOnMute && muted && this.state.isPlaying) {
      this.pause();
    }
    this.updateState({ isMuted: muted });
  }

  public setPlaybackRate(rate: number): void {
    const clamped = Math.max(0.5, Math.min(2.0, rate));
    this.audio.playbackRate = clamped;
    this.setAudioDspPreferences({ preservePitch: this.dspPrefs.preservePitch });
    this.updateState({ playbackRate: clamped });
  }

  public updateTrackLyrics(trackId: string, lyrics: MonochromeTrack['lyrics']): void {
    if (this.state.track && this.state.track.id === trackId && Array.isArray(lyrics) && lyrics.length > 0) {
      this.state = {
        ...this.state,
        track: {
          ...this.state.track,
          lyrics,
        },
      };
    }
    if (this.pendingTrack && this.pendingTrack.id === trackId && Array.isArray(lyrics) && lyrics.length > 0) {
      this.pendingTrack = {
        ...this.pendingTrack,
        lyrics,
      };
    }
  }

  public stop(): void {
    this.playGeneration += 1;
    this.clearStalledTimer();
    this.cancelFadeRamp();
    this.pendingFadeInOnPlay = false;
    this.fadeMultiplier = 1.0;
    this.pendingTrack = null;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.applyEffectiveAudioVolume();
    this.updateState({
      isPlaying: false,
      isBuffering: false,
      currentTime: 0,
      duration: 0,
      track: null,
      statusMessage: 'Ready',
      error: null,
    });
  }

  public clearTrack(): void {
    this.stop();
  }
}

export const globalAudio = GlobalAudioManager.getInstance();

