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
  resolveDirectNetEaseStream,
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

  private constructor() {
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.audio.crossOrigin = 'anonymous';

    const initialSettings = getMusicSettings();
    const initialEq = loadStoredEqConfig();
    const initialSpatial = loadStoredSpatialDetails();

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
    };

    this.setupAudioListeners();
    this.setupMediaSession();
    this.setupSettingsSyncListener();
    this.syncOrbitTimer();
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
      if (Number.isFinite(a.duration) && a.duration > 5) {
        const realDur = Math.round(a.duration);
        const isShortPreview = realDur <= 38;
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
        this.updateState({
          currentTime: a.currentTime,
          duration: this.getEffectiveDuration(),
        });
        this.updateMediaPositionState();
      }
    });

    a.addEventListener('durationchange', () => {
      if (Number.isFinite(a.duration) && a.duration > 0) {
        const actualDur = Math.round(a.duration);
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
   * Attempts strictly verified official full-length fallback playback:
   * Piped Official -> Invidious Official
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
    if (settings.sourceSite === 'tidal-strict') {
      return false;
    }

    this.isSwitchingFallback = true;

    const expectedDur =
      this.activeExpectedDurationSec > 40
        ? this.activeExpectedDurationSec
        : track.duration && track.duration > 40 && (track.officialVerified === true || (track.duration !== 215 && track.duration !== 218))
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
        label: 'Piped 公式',
        codec: 'Opus',
        bitrate: '256 kbps Opus',
      },
      {
        endpoint: `/api/music/invidious?q=${encodeURIComponent(query)}&title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(cleanArtist)}${strictParam}${durParam}`,
        sourceKey: 'invidious-official',
        label: 'Invidious 公式',
        codec: 'AAC',
        bitrate: '256 kbps AAC',
      },
    ];

    try {
      for (const source of candidates) {
        if (gen !== this.playGeneration) return false;
        try {
          this.updateState({
            statusMessage: isStoredJa()
              ? `公式音源を照合中 (${source.label}): ${track.title}`
              : `Verifying official stream (${source.label}): ${track.title}`,
          });
          const res = await backendFetch(source.endpoint, {
            signal: AbortSignal.timeout(9500),
          });
          if (!res.ok) continue;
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
          if (settings.strictOfficialOnly && data?.officialVerified !== true) {
            continue;
          }
          // Client-side hard gate on Piped/Invidious metadata (title + version tags + artist + <=12s duration)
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

          const urlsToTry = [data?.proxyUrl, data?.url]
            .filter((u): u is string => typeof u === 'string' && u.length > 0 && !isBackendReSearchAudioUrl(u))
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

            const streamInfo: ActiveStreamVerificationInfo = {
              source: source.sourceKey,
              sourceLabel: source.label,
              providerNode,
              qualityLabel: source.bitrate,
              codec: source.codec,
              bitrateKbps: 256,
              officialVerified: data?.officialVerified === true,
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
              officialVerified: streamInfo.officialVerified,
              duration: matchedDur,
              format: `${source.label} (${providerNode}) · ${source.bitrate}`,
              bitrate: source.bitrate,
            };

            this.updateState({
              isPlaying: true,
              isBuffering: false,
              error: null,
              playbackFailure: null,
              activeStreamInfo: streamInfo,
              duration: matchedDur,
              track: upgradedTrack,
              statusMessage: isStoredJa()
                ? `公式照合済 (${source.label} · ${providerNode}): ${track.title}`
                : `Official Verified (${source.label} · ${providerNode}): ${track.title}`,
            });
            this.syncMediaSessionMetadata(upgradedTrack);
            return true;
          }
        } catch {
          // Try next fallback source
        }
      }
      if (!keepCurrentOnFailure && gen === this.playGeneration) {
        this.updateState({
          statusMessage: isStoredJa()
            ? `${track.title} — 公式音源が見つかりませんでした`
            : `${track.title} — No verified official stream found`,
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
    reason?: 'preview' | 'duration_mismatch' | 'autoplay_blocked' | 'aborted' | 'play_error';
  }> {
    this.isVerifyingStream = true;
    const prevMuted = this.state.isMuted;
    try {
      // Mute while verifying actual loaded duration so a wrong track never plays audibly before rejection
      this.audio.muted = true;
      this.audio.src = url;
      this.applyStartSeekListener(startAtSec, gen);
      this.playPromise = this.audio.play();
      await this.playPromise;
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
          }, 1500);
          this.audio.addEventListener('loadedmetadata', onMeta);
          this.audio.addEventListener('durationchange', onMeta);
          this.audio.addEventListener('error', onErr);
        });
      }

      if (gen !== this.playGeneration) {
        this.audio.muted = prevMuted;
        return { ok: false, actualDur: 0, reason: 'aborted' };
      }

      // Reject 30s preview streams
      if (actualDur > 5 && actualDur <= 38) {
        try {
          this.audio.pause();
          this.audio.src = '';
        } catch {
          // ignore
        }
        this.audio.muted = prevMuted;
        return { ok: false, actualDur, reason: 'preview' };
      }

      // Post-playback actual duration check: > 12s mismatch stops immediately as potential wrong track
      if (expectedDurationSec > 40 && actualDur > 38) {
        const deltaSec = Math.round(actualDur - expectedDurationSec);
        if (Math.abs(deltaSec) > 12) {
          try {
            this.audio.pause();
            this.audio.src = '';
          } catch {
            // ignore
          }
          this.audio.muted = prevMuted;
          return { ok: false, actualDur, deltaSec, reason: 'duration_mismatch' };
        }
      }

      // Verification passed: restore user audio volume/mute state
      this.audio.muted = this.state.isMuted;
      this.audio.volume = this.state.isMuted ? 0 : this.state.volume;
      return { ok: true, actualDur };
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

    try {
      this.audio.pause();
    } catch {
      // ignore
    }
    this.audio.volume = this.state.isMuted ? 0 : this.state.volume;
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

    // Gather verified official duration reference if catalog track lacks duration
    let resolvedDurationHint = trackDurInitial;
    if (!resolvedDurationHint || resolvedDurationHint <= 40) {
      const hint = await Promise.race([
        fetchLrclibDurationHint(track.title, cleanArtist).catch(() => null),
        new Promise<null>((r) => setTimeout(() => r(null), 700)),
      ]);
      if (gen !== this.playGeneration) return;
      if (hint && hint > 40) {
        resolvedDurationHint = Math.round(hint);
      }
    }
    this.activeExpectedDurationSec = resolvedDurationHint;

    const attemptedCollector: AttemptedSourceEntry[] = [];
    let lastDurationMismatch: { actualDur: number; expectedDur: number; deltaSec: number; sourceLabel: string } | null = null;

    // Confirmed direct stream URL ONLY if it is a real non-preview stream URL (explicitly excluding /api/music/play and /api/music/info!)
    const directConfirmedAudioUrl =
      typeof track.audioUrl === 'string' &&
      /^https:\/\//i.test(track.audioUrl) &&
      !isBackendReSearchAudioUrl(track.audioUrl) &&
      !track.isPreview &&
      track.officialVerified === true
        ? track.audioUrl
        : null;

    if (directConfirmedAudioUrl && gen === this.playGeneration) {
      const check = await this.loadAndVerifyAudioUrl(
        directConfirmedAudioUrl,
        startAtSec,
        gen,
        resolvedDurationHint
      );
      if (check.reason === 'autoplay_blocked' || check.reason === 'aborted') return;
      if (check.ok) {
        const realDur = check.actualDur > 38 ? check.actualDur : resolvedDurationHint;
        const streamInfo: ActiveStreamVerificationInfo = {
          source: 'official-studio',
          sourceLabel: isStoredJa() ? '確定直リンク音源' : 'Confirmed Direct Stream',
          providerNode: new URL(directConfirmedAudioUrl).hostname,
          qualityLabel: track.bitrate || '320 kbps',
          codec: track.format || 'AAC/FLAC',
          officialVerified: true,
          requestedTitle: track.title,
          requestedArtist: cleanArtist,
          matchedTitle: track.title,
          matchedArtist: cleanArtist,
          matchedDurationSec: realDur > 0 ? realDur : undefined,
          expectedDurationSec: resolvedDurationHint > 0 ? resolvedDurationHint : undefined,
          durationDeltaSec:
            realDur > 0 && resolvedDurationHint > 0 ? Math.round(realDur - resolvedDurationHint) : 0,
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
            ? `公式照合済 (${streamInfo.providerNode}): ${track.title}`
            : `Official Verified (${streamInfo.providerNode}): ${track.title}`,
        });
        return;
      } else if (check.reason === 'duration_mismatch') {
        lastDurationMismatch = {
          actualDur: check.actualDur,
          expectedDur: resolvedDurationHint,
          deltaSec: check.deltaSec || 0,
          sourceLabel: '確定直リンク',
        };
        attemptedCollector.push({
          source: '確定直リンク',
          status: 'no_match',
          detail: `実尺不一致 (${check.actualDur}秒 vs 期待 ${resolvedDurationHint}秒) のため停止`,
        });
      }
    }

    // STAGE 1: Direct Confirmed ID Resolution (Tidal ID direct -> NetEase ID direct)
    if (settings.sourceSite !== 'official-piped' && gen === this.playGeneration) {
      if (confirmedTidalId) {
        const directTidalById = await Promise.race([
          resolveClientTidalProxyStream(track.title, cleanArtist, settings, {
            tidalId: confirmedTidalId,
            expectedDuration: resolvedDurationHint || undefined,
            forceRefresh,
            mode: 'id-only',
          }),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
        ]);
        if (gen !== this.playGeneration) return;
        if (directTidalById?.audioUrl) {
          const check = await this.loadAndVerifyAudioUrl(
            directTidalById.audioUrl,
            startAtSec,
            gen,
            resolvedDurationHint
          );
          if (check.reason === 'autoplay_blocked' || check.reason === 'aborted') return;
          if (check.ok) {
            const realDur =
              check.actualDur > 38
                ? check.actualDur
                : directTidalById.resolvedDuration && directTidalById.resolvedDuration > 38
                ? directTidalById.resolvedDuration
                : resolvedDurationHint;
            const streamInfo: ActiveStreamVerificationInfo = {
              source: 'tidal-proxy',
              sourceLabel: 'Tidal Proxy (確定ID)',
              providerNode: directTidalById.providerNode,
              qualityLabel: directTidalById.qualityLabel,
              codec: directTidalById.codec,
              bitrateKbps: directTidalById.bitrateKbps,
              officialVerified: true,
              requestedTitle: track.title,
              requestedArtist: cleanArtist,
              matchedTitle: directTidalById.matchedTitle,
              matchedArtist: directTidalById.matchedArtist,
              matchedDurationSec: realDur > 0 ? realDur : undefined,
              expectedDurationSec: resolvedDurationHint > 0 ? resolvedDurationHint : undefined,
              durationDeltaSec:
                realDur > 0 && resolvedDurationHint > 0 ? Math.round(realDur - resolvedDurationHint) : 0,
              resolvedAt: Date.now(),
              resolutionOrigin: 'browser-direct',
              attemptedSources: [
                ...attemptedCollector,
                {
                  source: 'Tidal Proxy (確定ID)',
                  status: 'ok',
                  detail: `${directTidalById.providerNode} (${directTidalById.qualityLabel})`,
                },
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
              track: {
                ...activeTrack,
                isPreview: false,
                isFullLengthStream: true,
                officialVerified: true,
                format: `Tidal Proxy (${directTidalById.providerNode}) · ${directTidalById.qualityLabel}`,
                bitrate: directTidalById.qualityLabel,
              },
              statusMessage: isStoredJa()
                ? `公式照合済 (Tidal Proxy · ${directTidalById.providerNode}): ${track.title}`
                : `Official Verified (Tidal Proxy · ${directTidalById.providerNode}): ${track.title}`,
            });
            return;
          } else if (check.reason === 'duration_mismatch') {
            lastDurationMismatch = {
              actualDur: check.actualDur,
              expectedDur: resolvedDurationHint,
              deltaSec: check.deltaSec || 0,
              sourceLabel: `Tidal Proxy 確定ID (${directTidalById.providerNode})`,
            };
            attemptedCollector.push({
              source: 'Tidal Proxy (確定ID)',
              status: 'no_match',
              detail: `再生後実尺不一致 (${check.actualDur}秒 vs 期待 ${resolvedDurationHint}秒) のため次経路へ切替`,
            });
          } else {
            attemptedCollector.push({
              source: 'Tidal Proxy (確定ID)',
              status: 'unreachable',
              detail: check.reason === 'preview' ? '30秒プレビューのため除外' : '直接IDストリームの再生に失敗',
            });
          }
        }
      } else if (idSource === 'netease' && track.monoTrackId && /^\d+$/.test(String(track.monoTrackId))) {
        const directNetEase = await resolveDirectNetEaseStream(String(track.monoTrackId));
        if (gen !== this.playGeneration) return;
        if (directNetEase?.audioUrl) {
          const check = await this.loadAndVerifyAudioUrl(
            directNetEase.audioUrl,
            startAtSec,
            gen,
            resolvedDurationHint
          );
          if (check.reason === 'autoplay_blocked' || check.reason === 'aborted') return;
          if (check.ok) {
            const realDur = check.actualDur > 38 ? check.actualDur : resolvedDurationHint;
            const durationConfirmed =
              resolvedDurationHint > 40 && check.actualDur > 38 && Math.abs(check.actualDur - resolvedDurationHint) <= 12;
            const streamInfo: ActiveStreamVerificationInfo = {
              source: 'official-studio',
              sourceLabel: 'NetEase (確定ID)',
              providerNode: directNetEase.providerNode,
              qualityLabel: directNetEase.qualityLabel,
              codec: directNetEase.codec,
              bitrateKbps: directNetEase.bitrateKbps,
              officialVerified: durationConfirmed,
              requestedTitle: track.title,
              requestedArtist: cleanArtist,
              matchedTitle: track.title,
              matchedArtist: cleanArtist,
              matchedDurationSec: realDur > 0 ? realDur : undefined,
              expectedDurationSec: resolvedDurationHint > 0 ? resolvedDurationHint : undefined,
              durationDeltaSec:
                realDur > 0 && resolvedDurationHint > 0 ? Math.round(realDur - resolvedDurationHint) : undefined,
              resolvedAt: Date.now(),
              resolutionOrigin: 'browser-direct',
              attemptedSources: [
                ...attemptedCollector,
                { source: 'NetEase (確定ID)', status: 'ok', detail: directNetEase.providerNode },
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
              track: {
                ...activeTrack,
                isPreview: false,
                isFullLengthStream: true,
                officialVerified: durationConfirmed,
                format: `NetEase ID · ${directNetEase.qualityLabel}`,
                bitrate: directNetEase.qualityLabel,
              },
              statusMessage: isStoredJa()
                ? `${durationConfirmed ? '公式照合済' : '確定ID再生中'} (NetEase): ${track.title}`
                : `${durationConfirmed ? 'Official Verified' : 'Playing Direct ID'} (NetEase): ${track.title}`,
            });
            return;
          } else if (check.reason === 'duration_mismatch') {
            lastDurationMismatch = {
              actualDur: check.actualDur,
              expectedDur: resolvedDurationHint,
              deltaSec: check.deltaSec || 0,
              sourceLabel: 'NetEase 確定ID',
            };
            attemptedCollector.push({
              source: 'NetEase (確定ID)',
              status: 'no_match',
              detail: `実尺不一致 (${check.actualDur}秒 vs 期待 ${resolvedDurationHint}秒) のため停止・次経路へ切替`,
            });
          } else {
            attemptedCollector.push({
              source: 'NetEase (確定ID)',
              status: 'unreachable',
              detail: check.reason === 'preview' ? '30秒プレビューのため除外' : 'NetEase確定IDストリームの再生に失敗',
            });
          }
        }
      }
    }

    // STAGE 2: Strict 3-Axis + Version-Tag Client-Side Tidal Proxy Re-Search
    if (settings.sourceSite !== 'official-piped' && gen === this.playGeneration) {
      try {
        const strictTidal = await Promise.race([
          resolveClientTidalProxyStream(track.title, cleanArtist, settings, {
            expectedDuration: resolvedDurationHint || undefined,
            forceRefresh,
            mode: 'search-only',
          }),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 3400)),
        ]);
        if (gen !== this.playGeneration) return;

        if (strictTidal?.audioUrl && (!settings.strictOfficialOnly || strictTidal.officialVerified)) {
          const check = await this.loadAndVerifyAudioUrl(
            strictTidal.audioUrl,
            startAtSec,
            gen,
            resolvedDurationHint
          );
          if (check.reason === 'autoplay_blocked' || check.reason === 'aborted') return;
          if (check.ok) {
            const realDur =
              check.actualDur > 38
                ? check.actualDur
                : strictTidal.resolvedDuration && strictTidal.resolvedDuration > 38
                ? strictTidal.resolvedDuration
                : resolvedDurationHint;
            const postVerified =
              strictTidal.officialVerified &&
              (resolvedDurationHint <= 40 ||
                check.actualDur <= 38 ||
                Math.abs(check.actualDur - resolvedDurationHint) <= 12);

            const streamInfo: ActiveStreamVerificationInfo = {
              source: 'tidal-proxy',
              sourceLabel: 'Tidal Proxy',
              providerNode: strictTidal.providerNode,
              qualityLabel: strictTidal.qualityLabel,
              codec: strictTidal.codec,
              bitrateKbps: strictTidal.bitrateKbps,
              officialVerified: postVerified,
              requestedTitle: track.title,
              requestedArtist: cleanArtist,
              matchedTitle: strictTidal.matchedTitle,
              matchedArtist: strictTidal.matchedArtist,
              matchedDurationSec: check.actualDur > 38 ? check.actualDur : strictTidal.resolvedDuration,
              expectedDurationSec: resolvedDurationHint > 0 ? resolvedDurationHint : undefined,
              durationDeltaSec:
                realDur > 0 && resolvedDurationHint > 0
                  ? Math.round(realDur - resolvedDurationHint)
                  : strictTidal.durationDeltaSec,
              resolvedAt: Date.now(),
              resolutionOrigin: 'browser-direct',
              attemptedSources: [
                ...attemptedCollector,
                {
                  source: 'Tidal Proxy (厳密照合)',
                  status: 'ok',
                  detail: `${strictTidal.providerNode} (${strictTidal.qualityLabel})`,
                },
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
              track: {
                ...activeTrack,
                isPreview: false,
                isFullLengthStream: true,
                officialVerified: postVerified,
                format: `Tidal Proxy (${strictTidal.providerNode}) · ${strictTidal.qualityLabel}`,
                bitrate: strictTidal.qualityLabel,
              },
              statusMessage: isStoredJa()
                ? `${postVerified ? '公式照合済' : '再生中'} (Tidal Proxy · ${strictTidal.providerNode}): ${track.title}`
                : `${postVerified ? 'Official Verified' : 'Playing'} (Tidal Proxy · ${strictTidal.providerNode}): ${track.title}`,
            });
            return;
          } else if (check.reason === 'duration_mismatch') {
            lastDurationMismatch = {
              actualDur: check.actualDur,
              expectedDur: resolvedDurationHint,
              deltaSec: check.deltaSec || 0,
              sourceLabel: `Tidal Proxy (${strictTidal.providerNode})`,
            };
            attemptedCollector.push({
              source: 'Tidal Proxy (厳密照合)',
              status: 'no_match',
              detail: `再生後実尺不一致 (${check.actualDur}秒 vs 期待 ${resolvedDurationHint}秒) のため停止`,
            });
          } else {
            attemptedCollector.push({
              source: 'Tidal Proxy (厳密照合)',
              status: 'unreachable',
              detail: check.reason === 'preview' ? '30秒プレビューのため除外' : '直接ストリーム再生に失敗したためサーバー経由で再照合します',
            });
          }
        } else {
          attemptedCollector.push({
            source: 'Tidal Proxy (厳密照合)',
            status: 'no_match',
            detail: '稼働ノードでタイトル・バージョン・アーティスト・曲長（±12秒）の一致候補なし',
          });
        }
      } catch {
        attemptedCollector.push({
          source: 'Tidal Proxy (厳密照合)',
          status: 'unreachable',
          detail: 'ブラウザから Tidal Proxy ノードへ接続できませんでした',
        });
      }
    }

    // STAGE 3: Backend Verified Resolution (/api/music/info -> streamToken -> /api/music/play?token=...)
    // Still enforces post-playback actual duration check (<= 12s) so backend re-search drift can never play a wrong song!
    let finalFailure: PlaybackFailureInfo | null = null;
    if (gen === this.playGeneration) {
      const serverRes = await resolveVerifiedOfficialStream({
        trackId: track.id,
        title: track.title,
        artist: cleanArtist,
        monoTrackId: confirmedTidalId || undefined,
        duration: resolvedDurationHint || undefined,
        idSource,
        forceRefresh,
      });
      if (gen !== this.playGeneration) return;

      if (serverRes.ok) {
        const s = serverRes.stream;
        const playCandidates = [
          s.proxyAudioUrl ? resolveBackendUrl(s.proxyAudioUrl) : '',
          s.audioUrl && /^https:\/\//i.test(s.audioUrl) && !isBackendReSearchAudioUrl(s.audioUrl) ? s.audioUrl : '',
        ].filter(Boolean);

        for (const streamUrl of playCandidates) {
          if (gen !== this.playGeneration) return;
          const check = await this.loadAndVerifyAudioUrl(
            streamUrl,
            startAtSec,
            gen,
            s.expectedDurationSec && s.expectedDurationSec > 40 ? s.expectedDurationSec : resolvedDurationHint
          );
          if (check.reason === 'autoplay_blocked' || check.reason === 'aborted') return;
          if (!check.ok) {
            if (check.reason === 'duration_mismatch') {
              const expRef = s.expectedDurationSec && s.expectedDurationSec > 40 ? s.expectedDurationSec : resolvedDurationHint;
              lastDurationMismatch = {
                actualDur: check.actualDur,
                expectedDur: expRef,
                deltaSec: check.deltaSec || 0,
                sourceLabel: `${s.sourceLabel} (${s.providerNode})`,
              };
              attemptedCollector.push({
                source: `${s.sourceLabel} (${s.providerNode})`,
                status: 'no_match',
                detail: `再生後実尺不一致 (${check.actualDur}秒 vs 期待 ${expRef}秒・差 ${Math.abs(check.deltaSec || 0)}秒) のため停止`,
              });
            }
            continue;
          }

          const realDur =
            check.actualDur > 38
              ? check.actualDur
              : s.matchedDurationSec && s.matchedDurationSec > 38
              ? s.matchedDurationSec
              : resolvedDurationHint;

          const streamInfo: ActiveStreamVerificationInfo = {
            source: s.source,
            sourceLabel: s.sourceLabel,
            providerNode: s.providerNode,
            qualityLabel: s.bitrate,
            codec: s.codec,
            bitrateKbps: s.br,
            officialVerified: true,
            requestedTitle: track.title,
            requestedArtist: cleanArtist,
            matchedTitle: s.matchedTitle,
            matchedArtist: s.matchedArtist,
            matchedDurationSec: check.actualDur > 38 ? check.actualDur : s.matchedDurationSec,
            expectedDurationSec: s.expectedDurationSec || (resolvedDurationHint > 0 ? resolvedDurationHint : undefined),
            durationDeltaSec:
              realDur > 0 && (s.expectedDurationSec || resolvedDurationHint) > 0
                ? Math.round(realDur - (s.expectedDurationSec || resolvedDurationHint))
                : s.durationDeltaSec,
            resolvedAt: Date.now(),
            resolutionOrigin: 'server',
            attemptedSources: [...attemptedCollector, ...(s.attemptedSources || [])],
          };

          const activeTrack = this.state.track || track;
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
              officialVerified: true,
              format: s.format,
              bitrate: s.bitrate,
            },
            statusMessage: isStoredJa()
              ? `公式照合済 (${s.sourceLabel} · ${s.providerNode}): ${track.title}`
              : `Official Verified (${s.sourceLabel} · ${s.providerNode}): ${track.title}`,
          });
          return;
        }

        if (s.attemptedSources) {
          attemptedCollector.push(...s.attemptedSources);
        }
      } else {
        finalFailure = {
          ...serverRes.failure,
          attemptedSources: [...attemptedCollector, ...serverRes.failure.attemptedSources],
        };
      }
    }

    // STAGE 4: Strict Piped / Invidious Official Fallback (enforces title, version tags, artist, and <=12s actual duration)
    if (gen === this.playGeneration) {
      const pipedOk = await this.tryFullLengthFallback(track, cleanArtist, startAtSec, false, gen);
      if (pipedOk || gen !== this.playGeneration) return;
      attemptedCollector.push({
        source: 'Piped / Invidious (公式照合)',
        status: 'no_match',
        detail: '厳密条件（タイトル・バージョン・アーティスト・実尺±12秒）を満たす候補なし',
      });
    }

    // STRICT FAILURE: Never play unverified/wrong songs or 30s previews! Stop cleanly & surface reason + Retry button.
    if (gen === this.playGeneration) {
      try {
        this.audio.pause();
        this.audio.src = '';
      } catch {
        // ignore
      }
      const failure: PlaybackFailureInfo = lastDurationMismatch
        ? {
            trackId: track.id,
            trackTitle: track.title,
            trackArtist: cleanArtist,
            reasonCode: 'duration_mismatch',
            messageJa: `別曲または別バージョンの可能性を検出したため再生を中止しました（期待尺 ${lastDurationMismatch.expectedDur}秒 / 取得実尺 ${lastDurationMismatch.actualDur}秒・差 ${Math.abs(lastDurationMismatch.deltaSec)}秒）。`,
            messageEn: `Playback stopped: possible wrong track or version detected (expected ${lastDurationMismatch.expectedDur}s, got ${lastDurationMismatch.actualDur}s, delta ${Math.abs(lastDurationMismatch.deltaSec)}s > 12s).`,
            expectedDurationSec: lastDurationMismatch.expectedDur,
            attemptedSources: attemptedCollector,
            failedAt: Date.now(),
          }
        : finalFailure || {
            trackId: track.id,
            trackTitle: track.title,
            trackArtist: cleanArtist,
            reasonCode: 'all_sources_failed',
            messageJa: `タイトル・バージョン・アーティスト・曲長（±12秒）が一致する公式音源が見つからなかったため再生を中止しました: ${track.title}`,
            messageEn: `Playback stopped: no official track matched strict Title, Version, Artist, and Duration (±12s) verification for "${track.title}".`,
            expectedDurationSec: resolvedDurationHint > 0 ? resolvedDurationHint : undefined,
            attemptedSources: attemptedCollector,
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
    try {
      this.audio.pause();
    } catch {
      // ignore
    }
    this.playPromise = null;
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
    if (!this.audio.src) {
      await this.playTrack(this.state.track, this.state.currentTime);
      return;
    }
    try {
      this.playPromise = this.audio.play();
      await this.playPromise;
      this.playPromise = null;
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
    this.audio.volume = this.state.isMuted ? 0 : clamped;
    this.updateState({ volume: clamped });
  }

  public setMuted(muted: boolean): void {
    this.audio.volume = muted ? 0 : this.state.volume;
    this.updateState({ isMuted: muted });
  }

  public setPlaybackRate(rate: number): void {
    const clamped = Math.max(0.5, Math.min(2.0, rate));
    this.audio.playbackRate = clamped;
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
    this.pendingTrack = null;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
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

