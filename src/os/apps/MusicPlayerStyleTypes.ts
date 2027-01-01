export type PlayerStyleId =
  | 'sleeve-disc'
  | 'classic-vinyl'
  | 'modern-vinyl'
  | 'cd-player'
  | 'cassette'
  | 'minimal';

export type PlayerSpinSpeed = 'slow' | 'normal' | 'fast';
export type DiscSlideAmount = 'subtle' | 'half' | 'wide';
export type DropTriggerMode = 'auto-end' | 'always' | 'off';

export interface PlayerStyleConfig {
  style: PlayerStyleId;
  spinSpeed: PlayerSpinSpeed;
  discSlideAmount: DiscSlideAmount;
  dropTrigger: DropTriggerMode;
  tonearmEnabled: boolean;
}

export interface PlayerStyleMeta {
  id: PlayerStyleId;
  labelJa: string;
  labelEn: string;
  subtitleJa: string;
  subtitleEn: string;
}

export const DEFAULT_PLAYER_STYLE_CONFIG: PlayerStyleConfig = {
  style: 'sleeve-disc',
  spinSpeed: 'normal',
  discSlideAmount: 'half',
  dropTrigger: 'auto-end',
  tonearmEnabled: true,
};

export const PLAYER_STYLE_CATALOG: PlayerStyleMeta[] = [
  {
    id: 'sleeve-disc',
    labelJa: 'ジャケット＆ディスク',
    labelEn: 'Sleeve & Disc',
    subtitleJa: '再生で袋から半分出て回転・曲終了で重力落下',
    subtitleEn: 'Disc slides out on play & drops on track end',
  },
  {
    id: 'classic-vinyl',
    labelJa: 'クラシックビニール',
    labelEn: 'Classic Vinyl',
    subtitleJa: '溝入り黒レコードと可動トーンアーム',
    subtitleEn: 'Grooved black vinyl with pivoting tonearm',
  },
  {
    id: 'modern-vinyl',
    labelJa: 'モダンビニール',
    labelEn: 'Modern Vinyl',
    subtitleJa: '半透明ケースとモダンなターンテーブル',
    subtitleEn: 'Frosted acrylic deck with sleek tonearm',
  },
  {
    id: 'cd-player',
    labelJa: 'CD',
    labelEn: 'CD Player',
    subtitleJa: 'スピーカーグリル付きポータブルCD筐体',
    subtitleEn: 'Portable CD housing with spinning artwork disc',
  },
  {
    id: 'cassette',
    labelJa: 'カセット',
    labelEn: 'Cassette',
    subtitleJa: 'アートワーク印刷シェルと同期回転リール',
    subtitleEn: 'Artwork cassette shell with dual rotating reels',
  },
  {
    id: 'minimal',
    labelJa: 'デフォルト',
    labelEn: 'Minimal',
    subtitleJa: 'クリーンな角丸ジャケット表示',
    subtitleEn: 'Clean elevated album artwork display',
  },
];

const STORAGE_KEY = 'glassium_music_player_style_v1';

const VALID_STYLES = new Set<string>(PLAYER_STYLE_CATALOG.map((s) => s.id));
const VALID_SPEEDS = new Set<string>(['slow', 'normal', 'fast']);
const VALID_SLIDES = new Set<string>(['subtle', 'half', 'wide']);
const VALID_DROPS = new Set<string>(['auto-end', 'always', 'off']);

export function loadPlayerStyleConfig(): PlayerStyleConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_PLAYER_STYLE_CONFIG };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PLAYER_STYLE_CONFIG };
    const parsed = JSON.parse(raw) as Partial<PlayerStyleConfig>;
    return {
      style:
        typeof parsed.style === 'string' && VALID_STYLES.has(parsed.style)
          ? (parsed.style as PlayerStyleId)
          : DEFAULT_PLAYER_STYLE_CONFIG.style,
      spinSpeed:
        typeof parsed.spinSpeed === 'string' && VALID_SPEEDS.has(parsed.spinSpeed)
          ? (parsed.spinSpeed as PlayerSpinSpeed)
          : DEFAULT_PLAYER_STYLE_CONFIG.spinSpeed,
      discSlideAmount:
        typeof parsed.discSlideAmount === 'string' && VALID_SLIDES.has(parsed.discSlideAmount)
          ? (parsed.discSlideAmount as DiscSlideAmount)
          : DEFAULT_PLAYER_STYLE_CONFIG.discSlideAmount,
      dropTrigger:
        typeof parsed.dropTrigger === 'string' && VALID_DROPS.has(parsed.dropTrigger)
          ? (parsed.dropTrigger as DropTriggerMode)
          : DEFAULT_PLAYER_STYLE_CONFIG.dropTrigger,
      tonearmEnabled:
        typeof parsed.tonearmEnabled === 'boolean'
          ? parsed.tonearmEnabled
          : DEFAULT_PLAYER_STYLE_CONFIG.tonearmEnabled,
    };
  } catch {
    return { ...DEFAULT_PLAYER_STYLE_CONFIG };
  }
}

export function savePlayerStyleConfig(config: PlayerStyleConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota errors
  }
}

export function getSpinDurationSeconds(speed: PlayerSpinSpeed): number {
  if (speed === 'slow') return 26;
  if (speed === 'fast') return 11;
  return 18;
}

export function getDiscSlidePercent(amount: DiscSlideAmount): {
  discOutPct: number;
  sleeveShiftPct: number;
} {
  if (amount === 'subtle') return { discOutPct: 36, sleeveShiftPct: -14 };
  if (amount === 'wide') return { discOutPct: 60, sleeveShiftPct: -22 };
  return { discOutPct: 50, sleeveShiftPct: -18 };
}
