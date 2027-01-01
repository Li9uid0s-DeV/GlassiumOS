import type { VisualizerPresetId } from './apps/MusicAudioVisualizerCanvas';

export type MusicSettingsTabId =
  | 'appearance'
  | 'interface'
  | 'audio'
  | 'scrobble'
  | 'downloads'
  | 'system';

import {
  blendHex,
  computeReadableTextColor,
  normalizeHexColor,
} from './apps/musicThemeColor';

export type MusicThemeId =
  | 'dynamic-artwork'
  | 'os-linked'
  | 'system'
  | 'black'
  | 'white'
  | 'dark'
  | 'ocean'
  | 'purple'
  | 'forest'
  | 'mocha'
  | 'macchiato'
  | 'frappe'
  | 'latte'
  | 'paper'
  | 'neon'
  | 'terminal'
  | 'soft'
  | 'custom'
  | string;

export interface MusicThemePalette {
  id: string;
  label: string;
  labelJa?: string;
  isDark: boolean;
  bg: string;
  surface: string;
  surfaceHover: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  accentText: string;
  previewSwatches: [string, string, string];
  category?: 'core' | 'gallery' | 'community';
  author?: string;
  popularity?: number;
}

export const CORE_MUSIC_THEMES: MusicThemePalette[] = [
  {
    id: 'dynamic-artwork',
    label: 'Dynamic',
    labelJa: '動的',
    isDark: true,
    bg: '#09090d',
    surface: '#121218',
    surfaceHover: '#1c1c25',
    border: 'rgba(255,255,255,0.12)',
    text: '#fafafa',
    textMuted: 'rgba(250,250,250,0.62)',
    accent: '#38bdf8',
    accentText: '#09090b',
    previewSwatches: ['#18181b', '#38bdf8', '#f43f5e'],
    category: 'core',
  },
  {
    id: 'os-linked',
    label: 'GlassiumOS',
    labelJa: 'GlassiumOS 連動',
    isDark: true,
    bg: '#09090b',
    surface: '#111114',
    surfaceHover: '#1a1a1f',
    border: 'rgba(255,255,255,0.11)',
    text: '#fafafa',
    textMuted: 'rgba(250,250,250,0.60)',
    accent: '#38bdf8',
    accentText: '#09090b',
    previewSwatches: ['#09090b', '#38bdf8', '#ffffff'],
    category: 'core',
  },
  {
    id: 'system',
    label: 'System',
    labelJa: 'システム',
    isDark: true,
    bg: '#09090b',
    surface: '#111114',
    surfaceHover: '#1a1a1f',
    border: 'rgba(255,255,255,0.10)',
    text: '#fafafa',
    textMuted: 'rgba(250,250,250,0.58)',
    accent: '#ffffff',
    accentText: '#09090b',
    previewSwatches: ['#09090b', '#1a1a1f', '#fafafa'],
    category: 'core',
  },
  {
    id: 'black',
    label: 'Black',
    labelJa: 'ブラック',
    isDark: true,
    bg: '#000000',
    surface: '#0a0a0a',
    surfaceHover: '#141414',
    border: 'rgba(255,255,255,0.11)',
    text: '#ffffff',
    textMuted: 'rgba(255,255,255,0.56)',
    accent: '#ffffff',
    accentText: '#000000',
    previewSwatches: ['#000000', '#141414', '#e4e4e7'],
    category: 'core',
  },
  {
    id: 'white',
    label: 'White',
    labelJa: 'ホワイト',
    isDark: false,
    bg: '#f7f7f8',
    surface: '#ffffff',
    surfaceHover: '#f0f1f3',
    border: 'rgba(15,23,42,0.11)',
    text: '#0f172a',
    textMuted: 'rgba(15,23,42,0.6)',
    accent: '#0f172a',
    accentText: '#ffffff',
    previewSwatches: ['#f7f7f8', '#ffffff', '#0f172a'],
    category: 'core',
  },
  {
    id: 'dark',
    label: 'Dark',
    labelJa: 'ダーク',
    isDark: true,
    bg: '#121215',
    surface: '#1b1b20',
    surfaceHover: '#25252b',
    border: 'rgba(255,255,255,0.10)',
    text: '#f4f4f5',
    textMuted: 'rgba(244,244,245,0.6)',
    accent: '#e4e4e7',
    accentText: '#111113',
    previewSwatches: ['#121215', '#1b1b20', '#a1a1aa'],
    category: 'core',
  },
  {
    id: 'ocean',
    label: 'Ocean',
    labelJa: 'オーシャン',
    isDark: true,
    bg: '#07131e',
    surface: '#0d1e2e',
    surfaceHover: '#142b40',
    border: 'rgba(125,211,252,0.16)',
    text: '#f0f9ff',
    textMuted: 'rgba(224,242,254,0.62)',
    accent: '#38bdf8',
    accentText: '#082f49',
    previewSwatches: ['#07131e', '#0d1e2e', '#38bdf8'],
    category: 'core',
  },
  {
    id: 'purple',
    label: 'Purple',
    labelJa: 'パープル',
    isDark: true,
    bg: '#120b1f',
    surface: '#1c1230',
    surfaceHover: '#271a42',
    border: 'rgba(196,181,253,0.16)',
    text: '#faf5ff',
    textMuted: 'rgba(233,213,255,0.62)',
    accent: '#c084fc',
    accentText: '#1e1033',
    previewSwatches: ['#120b1f', '#1c1230', '#c084fc'],
    category: 'core',
  },
  {
    id: 'forest',
    label: 'Forest',
    labelJa: 'フォレスト',
    isDark: true,
    bg: '#091612',
    surface: '#10241d',
    surfaceHover: '#183329',
    border: 'rgba(110,231,183,0.15)',
    text: '#ecfdf5',
    textMuted: 'rgba(209,250,229,0.6)',
    accent: '#34d399',
    accentText: '#052e1e',
    previewSwatches: ['#091612', '#10241d', '#34d399'],
    category: 'core',
  },
  {
    id: 'mocha',
    label: 'Mocha',
    labelJa: 'Mocha',
    isDark: true,
    bg: '#1e1e2e',
    surface: '#252638',
    surfaceHover: '#313244',
    border: 'rgba(205,214,244,0.13)',
    text: '#cdd6f4',
    textMuted: 'rgba(205,214,244,0.64)',
    accent: '#cba6f7',
    accentText: '#1e1e2e',
    previewSwatches: ['#1e1e2e', '#313244', '#cba6f7'],
    category: 'core',
  },
  {
    id: 'macchiato',
    label: 'Macchiato',
    labelJa: 'Macchiato',
    isDark: true,
    bg: '#24273a',
    surface: '#2d3147',
    surfaceHover: '#363a4f',
    border: 'rgba(202,211,245,0.13)',
    text: '#cad3f5',
    textMuted: 'rgba(202,211,245,0.65)',
    accent: '#8aadf4',
    accentText: '#181926',
    previewSwatches: ['#24273a', '#363a4f', '#8aadf4'],
    category: 'core',
  },
  {
    id: 'frappe',
    label: 'Frappé',
    labelJa: 'Frappé',
    isDark: true,
    bg: '#303446',
    surface: '#3a3f54',
    surfaceHover: '#414559',
    border: 'rgba(198,208,245,0.14)',
    text: '#c6d0f5',
    textMuted: 'rgba(198,208,245,0.68)',
    accent: '#ca9ee6',
    accentText: '#232634',
    previewSwatches: ['#303446', '#414559', '#ca9ee6'],
    category: 'core',
  },
  {
    id: 'latte',
    label: 'Latte',
    labelJa: 'Latte',
    isDark: false,
    bg: '#eff1f5',
    surface: '#f8f9fb',
    surfaceHover: '#e6e9ef',
    border: 'rgba(76,79,105,0.14)',
    text: '#4c4f69',
    textMuted: 'rgba(76,79,105,0.7)',
    accent: '#8839ef',
    accentText: '#ffffff',
    previewSwatches: ['#eff1f5', '#ffffff', '#8839ef'],
    category: 'core',
  },
  {
    id: 'custom',
    label: 'Custom',
    labelJa: 'カスタム',
    isDark: true,
    bg: '#0c0c10',
    surface: '#15151b',
    surfaceHover: '#1f1f28',
    border: 'rgba(255,255,255,0.12)',
    text: '#f8fafc',
    textMuted: 'rgba(248,250,252,0.6)',
    accent: '#fa243c',
    accentText: '#ffffff',
    previewSwatches: ['#0c0c10', '#fa243c', '#38bdf8'],
    category: 'core',
  },
];

export const THEME_GALLERY_ITEMS: MusicThemePalette[] = [
  {
    id: 'paper',
    label: 'Paper',
    isDark: false,
    bg: '#f4f0e8',
    surface: '#fbf9f4',
    surfaceHover: '#ebe4d6',
    border: 'rgba(41,37,36,0.12)',
    text: '#292524',
    textMuted: 'rgba(41,37,36,0.65)',
    accent: '#44403c',
    accentText: '#fafaf9',
    previewSwatches: ['#f4f0e8', '#fbf9f4', '#44403c'],
    category: 'gallery',
  },
  {
    id: 'neon',
    label: 'Neon',
    isDark: true,
    bg: '#06070d',
    surface: '#0e111f',
    surfaceHover: '#171c33',
    border: 'rgba(34,211,238,0.22)',
    text: '#ecfeff',
    textMuted: 'rgba(165,243,252,0.66)',
    accent: '#22d3ee',
    accentText: '#083344',
    previewSwatches: ['#06070d', '#22d3ee', '#e879f9'],
    category: 'gallery',
  },
  {
    id: 'terminal',
    label: 'Terminal',
    isDark: true,
    bg: '#050806',
    surface: '#0a120c',
    surfaceHover: '#101f14',
    border: 'rgba(74,222,128,0.18)',
    text: '#bbf7d0',
    textMuted: 'rgba(134,239,172,0.62)',
    accent: '#4ade80',
    accentText: '#052e16',
    previewSwatches: ['#050806', '#0a120c', '#4ade80'],
    category: 'gallery',
  },
  {
    id: 'soft',
    label: 'Soft',
    isDark: true,
    bg: '#1c1b1d',
    surface: '#262428',
    surfaceHover: '#322f35',
    border: 'rgba(255,255,255,0.09)',
    text: '#f5f0f2',
    textMuted: 'rgba(245,240,242,0.6)',
    accent: '#f9a8d4',
    accentText: '#1c1917',
    previewSwatches: ['#1c1b1d', '#262428', '#f9a8d4'],
    category: 'gallery',
  },
];

export const COMMUNITY_MUSIC_THEMES: MusicThemePalette[] = [
  {
    id: 'comm-purple-black',
    label: 'Purple and black',
    author: 'Glassium Lab',
    popularity: 98,
    isDark: true,
    bg: '#050308',
    surface: '#110a1a',
    surfaceHover: '#1d112b',
    border: 'rgba(168,85,247,0.2)',
    text: '#f3e8ff',
    textMuted: 'rgba(216,180,254,0.6)',
    accent: '#a855f7',
    accentText: '#ffffff',
    previewSwatches: ['#050308', '#a855f7', '#581c87'],
    category: 'community',
  },
  {
    id: 'comm-frutiger',
    label: 'Frutiger Glass',
    author: 'AquaStudio',
    popularity: 94,
    isDark: false,
    bg: '#e0f2fe',
    surface: '#f0f9ff',
    surfaceHover: '#bae6fd',
    border: 'rgba(2,132,199,0.2)',
    text: '#0c4a6e',
    textMuted: 'rgba(12,74,110,0.65)',
    accent: '#0284c7',
    accentText: '#ffffff',
    previewSwatches: ['#e0f2fe', '#38bdf8', '#4ade80'],
    category: 'community',
  },
  {
    id: 'comm-nordic-slate',
    label: 'Nordic Slate',
    author: 'FikaAudio',
    popularity: 91,
    isDark: true,
    bg: '#2e3440',
    surface: '#3b4252',
    surfaceHover: '#434c5e',
    border: 'rgba(216,222,233,0.14)',
    text: '#eceff4',
    textMuted: 'rgba(216,222,233,0.66)',
    accent: '#88c0d0',
    accentText: '#2e3440',
    previewSwatches: ['#2e3440', '#434c5e', '#88c0d0'],
    category: 'community',
  },
  {
    id: 'comm-midnight-crimson',
    label: 'Midnight Crimson',
    author: 'SoundDesk',
    popularity: 88,
    isDark: true,
    bg: '#0d0608',
    surface: '#1a0c10',
    surfaceHover: '#28131a',
    border: 'rgba(244,63,94,0.2)',
    text: '#ffe4e6',
    textMuted: 'rgba(254,205,211,0.6)',
    accent: '#fb7185',
    accentText: '#4c0519',
    previewSwatches: ['#0d0608', '#fb7185', '#881337'],
    category: 'community',
  },
  {
    id: 'comm-tokyo-rain',
    label: 'Tokyo Rain',
    author: 'ShibuyaWave',
    popularity: 86,
    isDark: true,
    bg: '#0a0f1c',
    surface: '#121b2e',
    surfaceHover: '#1a2742',
    border: 'rgba(96,165,250,0.18)',
    text: '#dbeafe',
    textMuted: 'rgba(191,219,254,0.6)',
    accent: '#60a5fa',
    accentText: '#0f172a',
    previewSwatches: ['#0a0f1c', '#1e3a8a', '#60a5fa'],
    category: 'community',
  },
  {
    id: 'comm-matcha-milk',
    label: 'Matcha Milk',
    author: 'KyotoTone',
    popularity: 82,
    isDark: false,
    bg: '#eef3eb',
    surface: '#f8fbf6',
    surfaceHover: '#dfe8da',
    border: 'rgba(63,98,18,0.14)',
    text: '#1f2d16',
    textMuted: 'rgba(31,45,22,0.65)',
    accent: '#4d7c0f',
    accentText: '#ffffff',
    previewSwatches: ['#eef3eb', '#a3e635', '#365314'],
    category: 'community',
  },
  {
    id: 'comm-amber-vinyl',
    label: 'Amber Vinyl',
    author: 'AnalogCore',
    popularity: 79,
    isDark: true,
    bg: '#130e08',
    surface: '#20180d',
    surfaceHover: '#2e2213',
    border: 'rgba(251,191,36,0.18)',
    text: '#fef3c7',
    textMuted: 'rgba(253,230,138,0.6)',
    accent: '#fbbf24',
    accentText: '#1c1917',
    previewSwatches: ['#130e08', '#d97706', '#fbbf24'],
    category: 'community',
  },
  {
    id: 'comm-carbon-studio',
    label: 'Carbon Studio',
    author: 'MixRoom',
    popularity: 75,
    isDark: true,
    bg: '#101112',
    surface: '#191b1d',
    surfaceHover: '#24272a',
    border: 'rgba(255,255,255,0.1)',
    text: '#e5e7eb',
    textMuted: 'rgba(229,231,235,0.58)',
    accent: '#9ca3af',
    accentText: '#09090b',
    previewSwatches: ['#101112', '#24272a', '#9ca3af'],
    category: 'community',
  },
];

export interface MusicFontPreset {
  id: string;
  label: string;
  cssFamily: string;
  googleSpec?: string;
}

export const MUSIC_FONT_PRESETS: MusicFontPreset[] = [
  {
    id: 'default',
    label: 'Glassium Sans (デフォルト)',
    cssFamily: 'var(--font-os-sans)',
  },
  {
    id: 'plus-jakarta',
    label: 'Plus Jakarta Sans',
    cssFamily: "'Plus Jakarta Sans', 'Noto Sans JP', sans-serif",
    googleSpec: 'Plus+Jakarta+Sans:wght@400;500;600;700;800',
  },
  {
    id: 'outfit',
    label: 'Outfit',
    cssFamily: "'Outfit', 'Noto Sans JP', sans-serif",
    googleSpec: 'Outfit:wght@400;500;600;700;800',
  },
  {
    id: 'manrope',
    label: 'Manrope',
    cssFamily: "'Manrope', 'Noto Sans JP', sans-serif",
    googleSpec: 'Manrope:wght@400;500;600;700;800',
  },
  {
    id: 'zen-maru',
    label: 'Zen Maru Gothic',
    cssFamily: "'Zen Maru Gothic', 'M PLUS Rounded 1c', sans-serif",
    googleSpec: 'Zen+Maru+Gothic:wght@400;500;700',
  },
  {
    id: 'noto-serif-jp',
    label: 'Noto Serif JP',
    cssFamily: "'Noto Serif JP', serif",
    googleSpec: 'Noto+Serif+JP:wght@400;600;700',
  },
  {
    id: 'jetbrains-mono',
    label: 'JetBrains Mono',
    cssFamily: "'JetBrains Mono', 'Noto Sans JP', monospace",
    googleSpec: 'JetBrains+Mono:wght@400;600;700',
  },
];

export type SidebarNavItemId =
  | 'home'
  | 'library'
  | 'recent'
  | 'import-export'
  | 'settings';

export const DEFAULT_SIDEBAR_ORDER: SidebarNavItemId[] = [
  'home',
  'library',
  'recent',
  'import-export',
  'settings',
];

export interface SavedAieqProfile {
  id: string;
  name: string;
  deviceModel: string;
  target: string;
  bands: number[];
  preampDb: number;
  createdAt: number;
}

export interface BlockedContentItem {
  id: string;
  kind: 'artist' | 'album' | 'track';
  label: string;
  addedAt: number;
}

export interface ShortcutBindings {
  playPause: string;
  nextTrack: string;
  prevTrack: string;
  searchFocus: string;
  toggleMute: string;
  toggleLyrics: string;
  openSettings: string;
}

export const DEFAULT_SHORTCUTS: ShortcutBindings = {
  playPause: 'Space',
  nextTrack: 'ArrowRight',
  prevTrack: 'ArrowLeft',
  searchFocus: '/',
  toggleMute: 'm',
  toggleLyrics: 'l',
  openSettings: ',',
};

export interface MusicPreferences {
  // Appearance
  themeId: MusicThemeId;
  customThemeBg: string;
  customThemeSurface: string;
  customThemeAccent: string;
  fontSource: 'preset' | 'google' | 'url' | 'upload';
  fontPresetId: string;
  customFontName: string;
  customFontUrl: string;
  fontSizePercent: number;
  dynamicColor: boolean;
  albumCoverBackground: boolean;
  waveformSeekbar: boolean;
  disableBlur: boolean;
  fullscreenCoverAction: 'lyrics' | 'play-pause' | 'zoom' | 'none';
  squareAlbumCover: boolean;
  cdAlbumCover: boolean;
  visualizerEnabled: boolean;
  visualizerPreset: VisualizerPresetId;
  visualizerMode: 'ambient' | 'spectrum' | 'pulse';
  visualizerSmartIntensity: boolean;
  visualizerSensitivity: number;
  visualizerBrightness: number;

  // Interface
  languageOverride: 'system' | 'ja' | 'en';
  showRecommendedSongs: boolean;
  showRecommendedAlbums: boolean;
  showRecommendedArtists: boolean;
  showListenAgain: boolean;
  compactArtists: boolean;
  compactAlbums: boolean;
  showQualityBadge: boolean;
  showAlbumReleaseYear: boolean;
  favoriteAlbumTracks: boolean;
  nowPlayingArtworkAction: 'fullscreen' | 'play-pause' | 'album' | 'none';
  romanizedLyrics: boolean;
  closePanelOnNavigate: boolean;
  backClosesPanelFirst: boolean;
  swipeNavEnabled: boolean;
  swipeNavReversed: boolean;
  sidebarOrder: SidebarNavItemId[];
  sidebarVisible: Record<SidebarNavItemId, boolean>;

  // Audio
  syncAcrossDevices: boolean;
  deviceName: string;
  autoPlayWhenQueueEnds: boolean;
  crossfadeEnabled: boolean;
  crossfadeSec: number;
  automix: boolean;
  skipSilence: boolean;
  playbackSpeed: number;
  preservePitch: boolean;
  replayGainMode: 'off' | 'track' | 'album';
  replayGainPreampDb: number;
  exponentialVolume: boolean;
  pauseOnMute: boolean;
  monoAudio: boolean;
  eqStudioMode: 'graphic' | 'parametric' | 'aieq' | 'speaker';
  aieqAutoPreamp: boolean;
  savedAieqProfiles: SavedAieqProfile[];

  // Scrobble / Listening Log
  scrobbleThresholdPercent: number;
  recordHistoryEnabled: boolean;

  // Downloads
  losslessContainer: 'FLAC' | 'ALAC' | 'WAV' | 'M4A';
  coverArtSize: number;
  downloadFolderLabel: string;
  localMediaFolderLabel: string;
  batchDownloadMode: 'zip' | 'individual';
  forceZipBlob: boolean;
  filenameTemplate: string;
  folderTemplate: string;
  splitDiscs: boolean;
  splitArtists: boolean;
  downloadLyricsLrc: boolean;
  includeCoverFile: boolean;
  generateM3u: boolean;
  generateM3u8: boolean;
  generateCue: boolean;
  generateNfo: boolean;
  generateJson: boolean;
  relativePaths: boolean;

  // System
  shortcuts: ShortcutBindings;
  autoUpdateCheck: boolean;
  localAnalyticsEnabled: boolean;
  blockedItems: BlockedContentItem[];
  developerMode: boolean;
}

const PREFS_STORAGE_KEY = 'glassium_music_preferences_v1';
const PREFS_EVENT_NAME = 'glassium-music-preferences-changed';

export const DEFAULT_MUSIC_PREFERENCES: MusicPreferences = {
  themeId: 'black',
  customThemeBg: '#0c0c10',
  customThemeSurface: '#15151b',
  customThemeAccent: '#fa243c',
  fontSource: 'preset',
  fontPresetId: 'default',
  customFontName: '',
  customFontUrl: '',
  fontSizePercent: 100,
  dynamicColor: true,
  albumCoverBackground: true,
  waveformSeekbar: false,
  disableBlur: false,
  fullscreenCoverAction: 'lyrics',
  squareAlbumCover: false,
  cdAlbumCover: false,
  visualizerEnabled: true,
  visualizerPreset: 'kawarp',
  visualizerMode: 'ambient',
  visualizerSmartIntensity: true,
  visualizerSensitivity: 100,
  visualizerBrightness: 100,

  languageOverride: 'system',
  showRecommendedSongs: true,
  showRecommendedAlbums: true,
  showRecommendedArtists: true,
  showListenAgain: true,
  compactArtists: false,
  compactAlbums: false,
  showQualityBadge: true,
  showAlbumReleaseYear: true,
  favoriteAlbumTracks: false,
  nowPlayingArtworkAction: 'fullscreen',
  romanizedLyrics: false,
  closePanelOnNavigate: true,
  backClosesPanelFirst: true,
  swipeNavEnabled: true,
  swipeNavReversed: false,
  sidebarOrder: [...DEFAULT_SIDEBAR_ORDER],
  sidebarVisible: {
    home: true,
    library: true,
    recent: true,
    'import-export': true,
    settings: true,
  },

  syncAcrossDevices: true,
  deviceName:
    typeof navigator !== 'undefined'
      ? /Android/i.test(navigator.userAgent)
        ? 'Chrome on Android'
        : /Mac/i.test(navigator.userAgent)
        ? 'Browser on macOS'
        : /Win/i.test(navigator.userAgent)
        ? 'Browser on Windows'
        : 'Chrome on Linux'
      : 'Glassium Web',
  autoPlayWhenQueueEnds: true,
  crossfadeEnabled: false,
  crossfadeSec: 4,
  automix: false,
  skipSilence: false,
  playbackSpeed: 1,
  preservePitch: true,
  replayGainMode: 'off',
  replayGainPreampDb: 0,
  exponentialVolume: false,
  pauseOnMute: false,
  monoAudio: false,
  eqStudioMode: 'aieq',
  aieqAutoPreamp: true,
  savedAieqProfiles: [],

  scrobbleThresholdPercent: 75,
  recordHistoryEnabled: true,

  losslessContainer: 'FLAC',
  coverArtSize: 1280,
  downloadFolderLabel: '',
  localMediaFolderLabel: '',
  batchDownloadMode: 'zip',
  forceZipBlob: false,
  filenameTemplate: '{trackNumber} - {artist} - {title}',
  folderTemplate: '{artist}/{album}',
  splitDiscs: true,
  splitArtists: false,
  downloadLyricsLrc: true,
  includeCoverFile: true,
  generateM3u: false,
  generateM3u8: true,
  generateCue: false,
  generateNfo: false,
  generateJson: false,
  relativePaths: true,

  shortcuts: { ...DEFAULT_SHORTCUTS },
  autoUpdateCheck: true,
  localAnalyticsEnabled: true,
  blockedItems: [],
  developerMode: false,
};

function sanitizeSidebarOrder(input: unknown): SidebarNavItemId[] {
  const valid = new Set<SidebarNavItemId>(DEFAULT_SIDEBAR_ORDER);
  const out: SidebarNavItemId[] = [];
  if (Array.isArray(input)) {
    for (const raw of input) {
      const id = raw as SidebarNavItemId;
      if (valid.has(id) && !out.includes(id)) out.push(id);
    }
  }
  for (const id of DEFAULT_SIDEBAR_ORDER) {
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

export function getMusicPreferences(): MusicPreferences {
  if (typeof window === 'undefined') return DEFAULT_MUSIC_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_MUSIC_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<MusicPreferences>;
    return {
      ...DEFAULT_MUSIC_PREFERENCES,
      ...parsed,
      sidebarOrder: sanitizeSidebarOrder(parsed.sidebarOrder),
      sidebarVisible: {
        ...DEFAULT_MUSIC_PREFERENCES.sidebarVisible,
        ...(parsed.sidebarVisible || {}),
      },
      shortcuts: {
        ...DEFAULT_SHORTCUTS,
        ...(parsed.shortcuts || {}),
      },
      savedAieqProfiles: Array.isArray(parsed.savedAieqProfiles)
        ? parsed.savedAieqProfiles.slice(0, 32)
        : [],
      blockedItems: Array.isArray(parsed.blockedItems)
        ? parsed.blockedItems.slice(0, 100)
        : [],
      fontSizePercent: Math.max(
        50,
        Math.min(200, Number(parsed.fontSizePercent) || 100)
      ),
      playbackSpeed: Math.max(
        0.5,
        Math.min(2.0, Number(parsed.playbackSpeed) || 1)
      ),
      crossfadeSec: Math.max(0, Math.min(12, Number(parsed.crossfadeSec ?? 4))),
      scrobbleThresholdPercent: Math.max(
        10,
        Math.min(100, Number(parsed.scrobbleThresholdPercent ?? 75))
      ),
    };
  } catch {
    return DEFAULT_MUSIC_PREFERENCES;
  }
}

export function saveMusicPreferences(
  patch: Partial<MusicPreferences>
): MusicPreferences {
  const prev = getMusicPreferences();
  const next: MusicPreferences = {
    ...prev,
    ...patch,
    sidebarOrder: patch.sidebarOrder
      ? sanitizeSidebarOrder(patch.sidebarOrder)
      : prev.sidebarOrder,
    sidebarVisible: patch.sidebarVisible
      ? { ...prev.sidebarVisible, ...patch.sidebarVisible }
      : prev.sidebarVisible,
    shortcuts: patch.shortcuts
      ? { ...prev.shortcuts, ...patch.shortcuts }
      : prev.shortcuts,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(
        new CustomEvent<MusicPreferences>(PREFS_EVENT_NAME, { detail: next })
      );
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function resetMusicPreferences(): MusicPreferences {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(PREFS_STORAGE_KEY);
      window.dispatchEvent(
        new CustomEvent<MusicPreferences>(PREFS_EVENT_NAME, {
          detail: DEFAULT_MUSIC_PREFERENCES,
        })
      );
    } catch {
      // ignore
    }
  }
  return DEFAULT_MUSIC_PREFERENCES;
}

export function subscribeMusicPreferences(
  listener: (prefs: MusicPreferences) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (evt: Event) => {
    const detail = (evt as CustomEvent<MusicPreferences>).detail;
    listener(detail || getMusicPreferences());
  };
  window.addEventListener(PREFS_EVENT_NAME, handler);
  return () => window.removeEventListener(PREFS_EVENT_NAME, handler);
}

export function resolveMusicTheme(
  prefs: MusicPreferences,
  osIsDark: boolean,
  osAccentHex?: string,
  artworkDominantHex?: string | null
): MusicThemePalette {
  const safeOsAccent = normalizeHexColor(osAccentHex, '#38bdf8');
  const withAutoContrast = (palette: MusicThemePalette, accentOverride?: string): MusicThemePalette => {
    const accent = normalizeHexColor(accentOverride ?? palette.accent, palette.accent);
    return {
      ...palette,
      accent,
      accentText: computeReadableTextColor(accent),
    };
  };

  if (prefs.themeId === 'dynamic-artwork') {
    const baseDark = CORE_MUSIC_THEMES.find((t) => t.id === (osIsDark ? 'black' : 'white')) || CORE_MUSIC_THEMES[2];
    const dynAccent = normalizeHexColor(artworkDominantHex || safeOsAccent, '#fa243c');
    const tintedBg = osIsDark
      ? blendHex('#08080b', dynAccent, 0.11)
      : blendHex('#f8f8fa', dynAccent, 0.08);
    const tintedSurface = osIsDark
      ? blendHex('#121218', dynAccent, 0.13)
      : blendHex('#ffffff', dynAccent, 0.05);
    return withAutoContrast(
      {
        ...baseDark,
        id: 'dynamic-artwork',
        label: 'Dynamic',
        labelJa: '動的',
        isDark: osIsDark,
        bg: tintedBg,
        surface: tintedSurface,
        surfaceHover: osIsDark
          ? blendHex('#1c1c24', dynAccent, 0.16)
          : blendHex('#eef0f4', dynAccent, 0.10),
        accent: dynAccent,
      },
      dynAccent
    );
  }

  if (prefs.themeId === 'os-linked') {
    const base =
      CORE_MUSIC_THEMES.find((t) => t.id === (osIsDark ? 'black' : 'white')) ||
      CORE_MUSIC_THEMES[2];
    return withAutoContrast(
      {
        ...base,
        id: 'os-linked',
        label: 'GlassiumOS',
        labelJa: 'GlassiumOS 連動',
        isDark: osIsDark,
        accent: safeOsAccent,
      },
      safeOsAccent
    );
  }

  if (prefs.themeId === 'system') {
    const base =
      CORE_MUSIC_THEMES.find((t) => t.id === (osIsDark ? 'black' : 'white')) ||
      CORE_MUSIC_THEMES[0];
    return withAutoContrast(base);
  }

  if (prefs.themeId === 'custom') {
    const customAccent = normalizeHexColor(prefs.customThemeAccent, '#fa243c');
    const customBg = normalizeHexColor(prefs.customThemeBg, '#0c0c10');
    const isCustomDark = computeReadableTextColor(customBg) === '#ffffff';
    return withAutoContrast({
      id: 'custom',
      label: 'Custom',
      labelJa: 'カスタム',
      isDark: isCustomDark,
      bg: customBg,
      surface: prefs.customThemeSurface || (isCustomDark ? '#15151b' : '#ffffff'),
      surfaceHover: isCustomDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)',
      border: isCustomDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)',
      text: isCustomDark ? '#f8fafc' : '#0f172a',
      textMuted: isCustomDark ? 'rgba(248,250,252,0.62)' : 'rgba(15,23,42,0.62)',
      accent: customAccent,
      accentText: computeReadableTextColor(customAccent),
      previewSwatches: [
        customBg,
        prefs.customThemeSurface || '#15151b',
        customAccent,
      ],
      category: 'core',
    });
  }

  const all = [
    ...CORE_MUSIC_THEMES,
    ...THEME_GALLERY_ITEMS,
    ...COMMUNITY_MUSIC_THEMES,
  ];
  const found = all.find((t) => t.id === prefs.themeId) || CORE_MUSIC_THEMES[3];
  return withAutoContrast(found);
}

export function resolveMusicFontFamily(prefs: MusicPreferences): string {
  if (prefs.fontSource === 'google' && prefs.customFontName.trim()) {
    return `'${prefs.customFontName.trim()}', 'Noto Sans JP', sans-serif`;
  }
  if (prefs.fontSource === 'url' && prefs.customFontName.trim()) {
    return `'${prefs.customFontName.trim()}', 'Noto Sans JP', sans-serif`;
  }
  const preset = MUSIC_FONT_PRESETS.find((f) => f.id === prefs.fontPresetId);
  return preset ? preset.cssFamily : 'var(--font-os-sans)';
}
