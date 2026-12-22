// -------------------------------------------------------------------------
// GlassiumOS 5 Global Audio Manager, Dolby Atmos 3D Spatial Engine & MediaSession
// Ensures a SINGLE HTMLAudioElement + Web Audio 3D DSP graph across the OS.
// -------------------------------------------------------------------------

import {
  MonochromeTrack,
  MusicSettingsConfig,
  AudioQualityTier,
  deriveTrackQualityTier,
  detectTrackIdSource,
  extractTidalTrackId,
  fetchLrclibDurationHint,
  getMusicSettings,
  isUnofficialTrackCandidate,
  saveMusicSettings,
  buildOfficialPlayUrl,
  resolveClientTidalProxyStream,
  resolveFullLengthAudioStream,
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
   * Attempts full-length fallback playback in priority order:
   * Piped API (multi-instance) -> Invidious API (multi-instance)
   * Preserves synchronized word-by-word lyrics and Dynamic Island metadata.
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

    const query = `${track.title} ${cleanArtist}`.trim();
    const strictParam = settings.strictOfficialOnly ? '&strict=1' : '';
    const durParam = track.duration && track.duration > 40 ? `&duration=${Math.round(track.duration)}` : '';
    const candidates: Array<{
      endpoint: string;
      label: string;
      format: string;
      bitrate: string;
    }> = [
      {
        endpoint: `/api/music/piped?q=${encodeURIComponent(query)}&title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(cleanArtist)}${strictParam}${durParam}`,
        label: 'Piped',
        format: 'Piped Full-Length Stream',
        bitrate: '256 kbps Opus',
      },
      {
        endpoint: `/api/music/invidious?q=${encodeURIComponent(query)}&title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(cleanArtist)}${strictParam}${durParam}`,
        label: 'Invidious',
        format: 'Invidious Full-Length Stream',
        bitrate: '256 kbps AAC',
      },
    ];

    try {
      for (const source of candidates) {
        if (gen !== this.playGeneration) return false;
        try {
          this.updateState({
            statusMessage: isStoredJa()
              ? `フル尺ストリーム検索中 (${source.label}): ${track.title}`
              : `Searching full-length stream (${source.label}): ${track.title}`,
          });
          const res = await backendFetch(source.endpoint, {
            signal: AbortSignal.timeout(9500),
          });
          if (!res.ok) continue;
          const data = (await res.json()) as {
            url?: string;
            proxyUrl?: string;
            duration?: number;
            officialVerified?: boolean;
          };
          if (settings.strictOfficialOnly && data?.officialVerified === false) {
            continue;
          }
          const urlsToTry = [data?.proxyUrl, data?.url]
            .filter((u): u is string => typeof u === 'string' && u.length > 0)
            .map((u) => (u.startsWith('/') ? resolveBackendUrl(u) : u));

          for (const candidateUrl of urlsToTry) {
            if (gen !== this.playGeneration) return false;
            try {
              this.audio.src = candidateUrl;
              this.applyStartSeekListener(startAtSec, gen);
              this.playPromise = this.audio.play();
              await this.playPromise;
              this.playPromise = null;

              if (gen !== this.playGeneration) return false;

              const currentDur =
                Number.isFinite(this.audio.duration) && this.audio.duration > 38
                  ? Math.round(this.audio.duration)
                  : data?.duration && data.duration > 38
                  ? Math.round(data.duration)
                  : track.duration > 38
                  ? track.duration
                  : 0;

              const verified = data?.officialVerified === true;
              const activeTrack = this.state.track || track;
              const upgradedTrack: MonochromeTrack = {
                ...activeTrack,
                lyrics: activeTrack.lyrics?.length ? activeTrack.lyrics : track.lyrics,
                isPreview: false,
                isFullLengthStream: true,
                officialVerified: verified,
                duration: currentDur,
                format: source.format,
                bitrate: verified ? `${source.bitrate} · Official` : source.bitrate,
              };

              this.updateState({
                isPlaying: true,
                isBuffering: false,
                error: null,
                duration: currentDur,
                track: upgradedTrack,
                statusMessage: isStoredJa()
                  ? `${verified ? '公式確認済み・再生中' : '再生中'} (${source.label}): ${track.title} — ${cleanArtist}`
                  : `${verified ? 'Official Verified' : 'Playing'} (${source.label}): ${track.title} — ${cleanArtist}`,
              });
              this.syncMediaSessionMetadata(upgradedTrack);
              return true;
            } catch (playErr: unknown) {
              this.playPromise = null;
              const errName = (playErr as Error)?.name;
              if (errName === 'NotAllowedError') {
                if (gen === this.playGeneration) this.setAutoplayBlockedError();
                return true; // Stop further fallback attempts; user needs to click Play
              }
              if (errName === 'AbortError' || gen !== this.playGeneration) {
                return false;
              }
            }
          }
        } catch {
          // Try next fallback source
        }
      }
      if (!keepCurrentOnFailure && gen === this.playGeneration) {
        this.updateState({
          statusMessage: isStoredJa()
            ? `${track.title} — 再生可能なフル尺ソースが見つかりませんでした`
            : `${track.title} — No playable full-length stream found`,
        });
      }
      return false;
    } finally {
      this.isSwitchingFallback = false;
    }
  }

  public async playTrack(track: MonochromeTrack, startAtSec = 0): Promise<void> {
    const gen = ++this.playGeneration;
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

    // Non-blocking hardware audio capability probe (never delays audio.play() user activation)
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

    const qualityBadge =
      settings.streamingQuality === 'lossless'
        ? this.atmosFallbackUsed
          ? 'FLAC Lossless (Atmos Auto-Fallback)'
          : 'FLAC Lossless'
        : `${settings.streamingQuality} kbps HIGH`;
    const sourceBadge =
      settings.sourceSite === 'official-piped'
        ? 'Piped / Invidious'
        : 'Tidal Proxy';

    try {
      this.audio.pause();
    } catch {
      // ignore
    }
    this.audio.volume = this.state.isMuted ? 0 : this.state.volume;
    this.audio.playbackRate = this.state.playbackRate;

    const trackDurInitial = track.duration && track.duration > 0 ? track.duration : 0;

    this.updateState({
      track: { ...track, idSource },
      currentTime: startAtSec,
      duration: trackDurInitial,
      isBuffering: true,
      error: null,
      statusMessage: `${isStoredJa() ? '音源を取得中' : 'Loading Track'} (${sourceBadge} · ${qualityBadge}${
        this.state.dolbyAtmosEnabled ? ' · Dolby Atmos' : ''
      }): ${track.title} — ${cleanArtist}`,
    });

    this.syncMediaSessionMetadata(track);

    // 1. Fast path: Local WAV/Blob/Data URL (GarageBand export or offline file)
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
          this.updateState({
            isPlaying: true,
            isBuffering: false,
            error: null,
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

    // Strict official-only guard against obviously unofficial cover/karaoke entries
    if (
      settings.strictOfficialOnly &&
      isUnofficialTrackCandidate(`${track.title} ${track.album || ''}`) &&
      !track.officialVerified
    ) {
      const blockedMsg = isStoredJa()
        ? `公式音源のみモードのため、カバー/非公式候補「${track.title}」の再生をスキップしました。設定でオフにできます。`
        : `Skipped unofficial/cover candidate "${track.title}" (Official-Only mode is enabled).`;
      this.updateState({
        isPlaying: false,
        isBuffering: false,
        error: blockedMsg,
        statusMessage: blockedMsg,
      });
      return;
    }

    // 2. Fast path: Confirmed direct non-preview HTTPS audioUrl on track (zero network awaits before play())
    const directConfirmedAudioUrl =
      typeof track.audioUrl === 'string' &&
      /^https:\/\//i.test(track.audioUrl) &&
      !track.audioUrl.includes('mzstatic.com') &&
      !track.audioUrl.includes('itunes.apple.com') &&
      !track.isPreview
        ? track.audioUrl
        : null;

    if (directConfirmedAudioUrl) {
      try {
        this.audio.src = directConfirmedAudioUrl;
        this.applyStartSeekListener(startAtSec, gen);
        this.playPromise = this.audio.play();
        await this.playPromise;
        this.playPromise = null;
        if (gen === this.playGeneration) {
          const loadedDur = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
          const realDur = loadedDur > 38 ? Math.round(loadedDur) : trackDurInitial;
          const activeTrack = this.state.track || track;
          this.updateState({
            isPlaying: true,
            isBuffering: false,
            duration: realDur,
            error: null,
            track: {
              ...activeTrack,
              isPreview: false,
              isFullLengthStream: true,
            },
            statusMessage: `${
              activeTrack.officialVerified
                ? isStoredJa()
                  ? '公式確認済み・再生中'
                  : 'Official Verified'
                : isStoredJa()
                ? '再生中'
                : 'Playing'
            }: ${track.title} — ${cleanArtist}`,
          });
          return;
        }
      } catch (errDirectUrl: unknown) {
        this.playPromise = null;
        const errName = (errDirectUrl as Error)?.name;
        if (errName === 'NotAllowedError') {
          if (gen === this.playGeneration) this.setAutoplayBlockedError();
          return;
        }
        if (errName === 'AbortError' || gen !== this.playGeneration) return;
      }
    }

    // Start LRCLIB studio duration hint in parallel (only awaited briefly when no confirmed Tidal ID)
    let resolvedDurationHint = trackDurInitial;
    const durationHintPromise =
      !resolvedDurationHint || resolvedDurationHint <= 40
        ? fetchLrclibDurationHint(track.title, cleanArtist).catch(() => null)
        : Promise.resolve<number | null>(null);

    if (!confirmedTidalId && (!resolvedDurationHint || resolvedDurationHint <= 40)) {
      const hint = await Promise.race([
        durationHintPromise,
        new Promise<null>((r) => setTimeout(() => r(null), 650)),
      ]);
      if (gen !== this.playGeneration) return;
      if (hint && hint > 40) {
        resolvedDurationHint = hint;
      }
    }

    const resolvedUrl = resolveBackendUrl(
      buildOfficialPlayUrl(
        {
          id: track.id,
          monoTrackId: track.monoTrackId,
          idSource,
          audioUrl: track.audioUrl,
          sourceUrl: track.sourceUrl,
          title: track.title,
          artist: cleanArtist,
          duration: resolvedDurationHint,
        },
        settings
      )
    );

    // 3. Backend Stream Proxy (/api/music/play) — called immediately while user gesture activation is fresh
    //    When confirmedTidalId exists, /api/music/play hits exact Tidal ID directly (zero search drift!).
    try {
      this.audio.src = resolvedUrl;
      this.applyStartSeekListener(startAtSec, gen);
      this.playPromise = this.audio.play();
      await this.playPromise;
      this.playPromise = null;
      if (gen !== this.playGeneration) return;

      const loadedDur = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
      const isOnlyPreview = loadedDur > 5 && loadedDur <= 38;
      if (isOnlyPreview && this.fallbackAttemptedForTrackId !== track.id) {
        this.fallbackAttemptedForTrackId = track.id;
        const switched = await this.tryFullLengthFallback(track, cleanArtist, startAtSec, true, gen);
        if (switched) return;
      }
      const realDur = loadedDur > 38 ? Math.round(loadedDur) : resolvedDurationHint;
      const verified = Boolean(confirmedTidalId) || track.officialVerified === true;
      const activeTrack = this.state.track || track;
      this.updateState({
        isPlaying: true,
        isBuffering: false,
        duration: realDur,
        error: null,
        track: {
          ...activeTrack,
          isPreview: false,
          isFullLengthStream: true,
          officialVerified: verified,
          format: `${sourceBadge} · ${qualityBadge}`,
          bitrate: verified ? `${qualityBadge} · Official` : qualityBadge,
        },
        statusMessage: `${
          verified
            ? isStoredJa()
              ? '公式確認済み・再生中'
              : 'Official Verified'
            : isStoredJa()
            ? '再生中'
            : 'Playing'
        } (${sourceBadge} · ${qualityBadge}): ${track.title} — ${cleanArtist}`,
      });
      return;
    } catch (err: unknown) {
      this.playPromise = null;
      const errName = (err as Error)?.name;
      if (errName === 'NotAllowedError') {
        if (gen === this.playGeneration) this.setAutoplayBlockedError();
        return;
      }
      if (errName === 'AbortError' || gen !== this.playGeneration) {
        return;
      }
    }

    // 4. Direct Browser Tidal Proxy (uses confirmedTidalId directly first, else strict title+artist+duration search)
    if (settings.sourceSite !== 'official-piped' && gen === this.playGeneration) {
      try {
        if (!resolvedDurationHint || resolvedDurationHint <= 40) {
          const hint = await Promise.race([
            durationHintPromise,
            new Promise<null>((r) => setTimeout(() => r(null), 350)),
          ]);
          if (hint && hint > 40) resolvedDurationHint = hint;
        }
        const directTidal = await Promise.race([
          resolveClientTidalProxyStream(track.title, cleanArtist, settings, {
            tidalId: confirmedTidalId || undefined,
            expectedDuration: resolvedDurationHint || undefined,
          }),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 4200)),
        ]);
        if (directTidal?.audioUrl && gen === this.playGeneration) {
          this.audio.src = directTidal.audioUrl;
          this.applyStartSeekListener(startAtSec, gen);
          this.playPromise = this.audio.play();
          await this.playPromise;
          this.playPromise = null;
          if (gen === this.playGeneration) {
            const loadedDur = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
            const realDur =
              loadedDur > 38
                ? Math.round(loadedDur)
                : directTidal.resolvedDuration && directTidal.resolvedDuration > 38
                ? directTidal.resolvedDuration
                : resolvedDurationHint;
            const activeTrack = this.state.track || track;
            const verified = directTidal.officialVerified === true;
            this.updateState({
              isPlaying: true,
              isBuffering: false,
              duration: realDur,
              error: null,
              track: {
                ...activeTrack,
                isPreview: false,
                isFullLengthStream: true,
                officialVerified: verified,
                format: `Tidal Proxy (${directTidal.providerNode}) · ${directTidal.qualityLabel}`,
                bitrate: verified ? `${directTidal.qualityLabel} · Official` : directTidal.qualityLabel,
              },
              statusMessage: `${
                verified
                  ? isStoredJa()
                    ? '公式確認済み・再生中'
                    : 'Official Verified'
                  : isStoredJa()
                  ? '再生中'
                  : 'Playing'
              } (Tidal Proxy · ${directTidal.qualityLabel}): ${track.title} — ${cleanArtist}`,
            });
            return;
          }
        }
      } catch (errDirect: unknown) {
        this.playPromise = null;
        const errName = (errDirect as Error)?.name;
        if (errName === 'NotAllowedError') {
          if (gen === this.playGeneration) this.setAutoplayBlockedError();
          return;
        }
        if (errName === 'AbortError' || gen !== this.playGeneration) {
          return;
        }
      }
    }

    // 5. Query /api/music/info for resolved stream metadata & URL
    if (gen === this.playGeneration) {
      try {
        const directStream = await resolveFullLengthAudioStream(
          track.title,
          cleanArtist,
          confirmedTidalId || undefined,
          resolvedDurationHint || undefined,
          idSource
        );
        if (gen !== this.playGeneration) return;

        const clientAudioUrl = directStream?.proxyAudioUrl
          ? resolveBackendUrl(directStream.proxyAudioUrl)
          : directStream?.audioUrl || null;

        if (clientAudioUrl) {
          const isPreview = Boolean(
            directStream?.isPreview ||
              clientAudioUrl.includes('mzstatic.com') ||
              clientAudioUrl.includes('itunes.apple.com')
          );

          if (!isPreview) {
            this.audio.src = clientAudioUrl;
            this.applyStartSeekListener(startAtSec, gen);
            this.playPromise = this.audio.play();
            await this.playPromise;
            this.playPromise = null;
            if (gen !== this.playGeneration) return;

            const provLabel =
              directStream?.provider === 'tidal-proxy'
                ? 'Tidal Proxy'
                : directStream?.provider === 'piped'
                ? 'Piped'
                : directStream?.provider === 'invidious'
                ? 'Invidious'
                : sourceBadge;
            const verified = directStream?.officialVerified === true;
            this.updateState({
              isPlaying: true,
              isBuffering: false,
              error: null,
              track: this.state.track
                ? {
                    ...this.state.track,
                    isPreview: false,
                    isFullLengthStream: true,
                    officialVerified: verified,
                    format: directStream?.format || `${provLabel} · ${qualityBadge}`,
                    bitrate: directStream?.bitrate || qualityBadge,
                  }
                : null,
              statusMessage: `${
                verified
                  ? isStoredJa()
                    ? '公式確認済み・再生中'
                    : 'Official Verified'
                  : isStoredJa()
                  ? '再生中'
                  : 'Playing'
              } (${provLabel} · ${qualityBadge}): ${track.title} — ${cleanArtist}`,
            });
            return;
          }
        }
      } catch (err3: unknown) {
        this.playPromise = null;
        const errName = (err3 as Error)?.name;
        if (errName === 'NotAllowedError') {
          if (gen === this.playGeneration) this.setAutoplayBlockedError();
          return;
        }
        if (errName === 'AbortError' || gen !== this.playGeneration) {
          return;
        }
      }
    }

    // 6. Piped -> Invidious Full-Length Fallback (skipped if tidal-strict)
    if (gen === this.playGeneration && this.fallbackAttemptedForTrackId !== track.id) {
      this.fallbackAttemptedForTrackId = track.id;
      const fallbackOk = await this.tryFullLengthFallback(track, cleanArtist, startAtSec, false, gen);
      if (fallbackOk) return;
    }

    // Final failure feedback
    if (gen === this.playGeneration) {
      const notFoundMsg = isStoredJa()
        ? `再生可能な音源を確認できませんでした（Tidal Proxy / Piped・Invidious）: ${track.title}`
        : `No playable audio stream found on Tidal Proxy or Piped/Invidious: ${track.title}`;
      this.updateState({
        isPlaying: false,
        isBuffering: false,
        error: notFoundMsg,
        statusMessage: notFoundMsg,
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

