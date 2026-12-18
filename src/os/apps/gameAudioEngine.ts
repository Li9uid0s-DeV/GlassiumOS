import { globalAudio } from '../globalAudioManager';

export const GAME_EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;
export const GAME_EQ_LABELS = ['32Hz', '64Hz', '125Hz', '250Hz', '500Hz', '1kHz', '2kHz', '4kHz', '8kHz', '16kHz'] as const;

export interface GameEqPreset {
  id: string;
  name: string;
  nameJa: string;
  icon: string;
  preampDb: number;
  bands: number[]; // 10 bands, -12 to +12 dB
  isCustom?: boolean;
}

export const GAME_EQ_PRESETS: GameEqPreset[] = [
  { id: 'flat', name: 'Flat', nameJa: 'Flat', icon: 'Sliders', preampDb: 0, bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: 'fps', name: 'FPS', nameJa: 'FPS', icon: 'Crosshair', preampDb: -1, bands: [-3, -2, 0, 1.5, 2.5, 4.5, 6.0, 5.5, 3.5, 2.0] },
  { id: 'rpg', name: 'RPG', nameJa: 'RPG', icon: 'Compass', preampDb: -1, bands: [3.5, 2.5, 1.5, 0.5, 1.0, 2.0, 2.5, 3.0, 3.5, 2.5] },
  { id: 'racing', name: 'Racing', nameJa: 'Racing', icon: 'Gauge', preampDb: -1.5, bands: [6.0, 5.0, 3.5, 1.0, 0, 1.5, 3.0, 3.5, 2.0, 1.0] },
  { id: 'horror', name: 'Horror', nameJa: 'Horror', icon: 'Eye', preampDb: -0.5, bands: [5.5, 4.0, 1.5, -1.5, -1.0, 2.0, 4.5, 5.0, 4.0, 3.5] },
  { id: 'rhythm', name: 'Rhythm', nameJa: 'Rhythm', icon: 'Music', preampDb: -1, bands: [4.0, 3.0, 1.5, 0.5, 1.5, 2.5, 3.5, 4.0, 4.5, 3.5] },
  { id: 'action', name: 'Action', nameJa: 'Action', icon: 'Zap', preampDb: -1.5, bands: [5.5, 4.5, 3.0, 0.5, -0.5, 1.5, 3.5, 4.0, 3.0, 2.0] },
  { id: 'bass-boost', name: 'Bass Boost', nameJa: 'Bass Boost', icon: 'Volume2', preampDb: -2.5, bands: [8.5, 7.0, 5.0, 2.0, 0, -0.5, 0.5, 1.0, 1.5, 1.0] },
  { id: 'low-cut', name: 'Low Cut', nameJa: '低音カット', icon: 'Filter', preampDb: 1.0, bands: [-10, -8, -5, -2, 0, 1.0, 1.5, 2.0, 2.0, 1.5] },
  { id: 'treble-boost', name: 'Treble Boost', nameJa: '高音ブースト', icon: 'Sparkles', preampDb: -1.0, bands: [-1, -0.5, 0, 0.5, 1.0, 2.5, 4.5, 6.5, 8.0, 7.5] },
];

export interface VcParticipantAudio {
  uid: string;
  name: string;
  volume: number; // 0..100
  muted: boolean;
  speaking?: boolean;
}

export interface GameAudioState {
  masterMuted: boolean;
  gameVolume: number; // 0..100
  gameMuted: boolean;
  musicVolume: number; // 0..100
  musicMuted: boolean;
  vcVolume: number; // 0..100
  vcMuted: boolean;
  preampDb: number; // -12..+6
  bands: number[]; // 10 bands, -12..+12
  activePresetId: string;
  spatial3D: boolean;
  customPresets: GameEqPreset[];
  vcParticipants: VcParticipantAudio[];
}

const LS_GAME_AUDIO_STATE = 'glassium_game_audio_state_v1';

const DEFAULT_AUDIO_STATE: GameAudioState = {
  masterMuted: false,
  gameVolume: 85,
  gameMuted: false,
  musicVolume: 65,
  musicMuted: false,
  vcVolume: 90,
  vcMuted: false,
  preampDb: 0,
  bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  activePresetId: 'flat',
  spatial3D: false,
  customPresets: [],
  vcParticipants: [
    { uid: 'squad-nova', name: 'Nova (Squad)', volume: 90, muted: false, speaking: false },
    { uid: 'squad-sora', name: 'Sora (Voice)', volume: 82, muted: false, speaking: false },
  ],
};

class GameHubAudioEngine {
  private ctx: AudioContext | null = null;
  private preampNode: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private filterNodes: BiquadFilterNode[] = [];
  private pannerNode: PannerNode | null = null;
  private state: GameAudioState;
  private listeners = new Set<(s: GameAudioState) => void>();

  constructor() {
    this.state = this.loadState();
  }

  private loadState(): GameAudioState {
    try {
      const raw = localStorage.getItem(LS_GAME_AUDIO_STATE);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GameAudioState>;
        return {
          ...DEFAULT_AUDIO_STATE,
          ...parsed,
          bands:
            Array.isArray(parsed.bands) && parsed.bands.length === 10
              ? parsed.bands
              : [...DEFAULT_AUDIO_STATE.bands],
          customPresets: Array.isArray(parsed.customPresets) ? parsed.customPresets : [],
          vcParticipants:
            Array.isArray(parsed.vcParticipants) && parsed.vcParticipants.length > 0
              ? parsed.vcParticipants
              : DEFAULT_AUDIO_STATE.vcParticipants,
        };
      }
    } catch {
      // ignore
    }
    return { ...DEFAULT_AUDIO_STATE };
  }

  private persist(): void {
    try {
      localStorage.setItem(LS_GAME_AUDIO_STATE, JSON.stringify(this.state));
    } catch {
      // ignore
    }
  }

  private emit(): void {
    const snap = { ...this.state, bands: [...this.state.bands], customPresets: [...this.state.customPresets], vcParticipants: [...this.state.vcParticipants] };
    this.listeners.forEach((fn) => fn(snap));
  }

  private ensureGraph(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
      this.preampNode = this.ctx.createGain();
      this.masterGain = this.ctx.createGain();
      this.pannerNode = this.ctx.createPanner();
      this.pannerNode.panningModel = 'HRTF';
      this.pannerNode.distanceModel = 'inverse';
      this.pannerNode.positionZ.setValueAtTime(-1.2, this.ctx.currentTime);

      this.filterNodes = GAME_EQ_FREQUENCIES.map((freq, idx) => {
        const f = this.ctx!.createBiquadFilter();
        f.type = idx === 0 ? 'lowshelf' : idx === GAME_EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
        f.frequency.value = freq;
        f.Q.value = 1.15;
        f.gain.value = this.state.bands[idx] || 0;
        return f;
      });

      let prev: AudioNode = this.preampNode;
      for (const f of this.filterNodes) {
        prev.connect(f);
        prev = f;
      }
      prev.connect(this.pannerNode);
      this.pannerNode.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.applyGraphParams();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private applyGraphParams(): void {
    // Sync music volume directly to OS Global Audio Manager
    const effectiveMusic = this.state.masterMuted || this.state.musicMuted ? 0 : this.state.musicVolume / 100;
    try {
      globalAudio.setVolume(effectiveMusic);
    } catch {
      // ignore
    }

    if (!this.ctx || !this.preampNode || !this.masterGain || !this.pannerNode) return;
    const now = this.ctx.currentTime;
    const preampLinear = Math.pow(10, this.state.preampDb / 20);
    this.preampNode.gain.setTargetAtTime(preampLinear, now, 0.02);

    const gameLinear = this.state.masterMuted || this.state.gameMuted ? 0 : this.state.gameVolume / 100;
    this.masterGain.gain.setTargetAtTime(gameLinear, now, 0.02);

    this.filterNodes.forEach((node, i) => {
      node.gain.setTargetAtTime(this.state.bands[i] ?? 0, now, 0.02);
    });

    if (this.state.spatial3D) {
      this.pannerNode.panningModel = 'HRTF';
      this.pannerNode.positionX.setTargetAtTime(0.45, now, 0.05);
      this.pannerNode.positionY.setTargetAtTime(0.15, now, 0.05);
      this.pannerNode.positionZ.setTargetAtTime(-1.4, now, 0.05);
    } else {
      this.pannerNode.positionX.setTargetAtTime(0, now, 0.05);
      this.pannerNode.positionY.setTargetAtTime(0, now, 0.05);
      this.pannerNode.positionZ.setTargetAtTime(-0.01, now, 0.05);
    }
  }

  getState(): GameAudioState {
    return this.state;
  }

  subscribe(fn: (s: GameAudioState) => void): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => {
      this.listeners.delete(fn);
    };
  }

  update(patch: Partial<GameAudioState>): void {
    this.state = { ...this.state, ...patch };
    this.ensureGraph();
    this.applyGraphParams();
    this.persist();
    this.emit();
  }

  setBand(index: number, db: number): void {
    if (index < 0 || index >= 10) return;
    const next = [...this.state.bands];
    next[index] = Math.round(Math.max(-12, Math.min(12, db)) * 10) / 10;
    this.update({ bands: next, activePresetId: 'custom' });
  }

  applyPreset(preset: GameEqPreset): void {
    this.update({
      preampDb: preset.preampDb,
      bands: [...preset.bands],
      activePresetId: preset.id,
    });
  }

  saveCustomProfile(name: string): GameEqPreset {
    const trimmed = name.trim().slice(0, 28) || `Profile ${this.state.customPresets.length + 1}`;
    const preset: GameEqPreset = {
      id: `custom-${Date.now()}`,
      name: trimmed,
      nameJa: trimmed,
      icon: 'Star',
      preampDb: this.state.preampDb,
      bands: [...this.state.bands],
      isCustom: true,
    };
    this.update({
      customPresets: [preset, ...this.state.customPresets.slice(0, 11)],
      activePresetId: preset.id,
    });
    return preset;
  }

  deleteCustomProfile(id: string): void {
    this.update({
      customPresets: this.state.customPresets.filter((p) => p.id !== id),
      activePresetId: this.state.activePresetId === id ? 'custom' : this.state.activePresetId,
    });
  }

  syncRemoteVcParticipants(remote: Array<{ uid: string; name: string; muted?: boolean }>): void {
    if (remote.length === 0) return;
    const prevMap = new Map(this.state.vcParticipants.map((p) => [p.uid, p]));
    const merged: VcParticipantAudio[] = remote.map((r) => {
      const existing = prevMap.get(r.uid);
      return {
        uid: r.uid,
        name: r.name,
        volume: existing?.volume ?? 88,
        muted: existing ? existing.muted : Boolean(r.muted),
        speaking: false,
      };
    });
    this.state = { ...this.state, vcParticipants: merged };
    this.emit();
  }

  updateVcParticipant(uid: string, patch: Partial<Pick<VcParticipantAudio, 'volume' | 'muted'>>): void {
    const next = this.state.vcParticipants.map((p) => (p.uid === uid ? { ...p, ...patch } : p));
    this.update({ vcParticipants: next });
  }

  /** Plays a crisp spatialized harmonic chime through the active EQ + HRTF Panner graph */
  playTestPulse(): void {
    const ctx = this.ensureGraph();
    if (!ctx || !this.preampNode || !this.pannerNode) return;
    const now = ctx.currentTime;
    const freqs = [261.63, 329.63, 392.0, 523.25];
    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now + i * 0.06);
      gain.gain.setValueAtTime(0.001, now + i * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.06 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.06 + 0.36);
      osc.connect(gain);
      gain.connect(this.preampNode!);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.38);
    });
    if (this.state.spatial3D) {
      // Orbit panner gently left -> right for unmistakable HRTF 3D spatial perception
      this.pannerNode.positionX.setValueAtTime(-1.8, now);
      this.pannerNode.positionX.linearRampToValueAtTime(1.8, now + 0.45);
      this.pannerNode.positionX.linearRampToValueAtTime(0.35, now + 0.7);
    }
  }
}

export const gameAudioEngine = new GameHubAudioEngine();
