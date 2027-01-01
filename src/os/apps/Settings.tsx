import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence, LayoutGroup } from 'framer-motion';
import { useOS, Wallpaper, AuroraColor } from '../OSContext';
import {
  AppId,
  ShellMode,
  DesignEngine,
  LockScreenStyle,
  SleepClockStyle,
  SleepBackground,
  ClockPosition,
  DesktopIconSize,
  DESKTOP_ICON_SIZE_PRESETS,
  ACCENT_COLOR_PRESETS,
  ThemeMode,
  NebulaPreset,
  MOBILE_OS_MODES,
} from '../types';
import {
  DynamicWorldWallpaperConfig,
  DYNAMIC_LOCATION_PRESETS,
  loadDynamicWorldConfig,
  saveDynamicWorldConfig,
} from '../DynamicWorldWallpaper';
import { WALLPAPERS, getWallpaperLabel } from '../wallpapers';
import { Icon } from '../Icon';
import { StoragePersistenceCard } from './StoragePersistenceCard';
import { CloudSyncDomainsCard } from './CloudSyncDomainsCard';
import { formatWakeLockReasonLabel, type WakeLockMaxHoldMinutes } from '../wakeLockManager';
import { AvatarRenderer, DEFAULT_VECTOR_AVATARS } from '../avatarIcons';
import { useWindowMorphDock } from '../WindowMorphDock';
import {
  requestAIChat,
  AIProviderConfig,
  AIProviderMode,
  AITierId,
  AI_TIER_METADATA,
  DEFAULT_TIER_ORDER,
  DEFAULT_ENABLED_TIERS,
  OPENROUTER_FREE_MODEL_PRESETS,
  isStrictOpenRouterFreeModel,
  loadAIProviderConfig,
  saveAIProviderConfig,
  resetAISessionHealth,
} from '../aiClient';
import {
  CLOAK_PRESETS,
  StealthCloakConfig,
  loadStealthCloakConfig,
  applyTabCloak,
  launchStealthAboutBlank,
  launchStealthBlob,
  isStealthNoticeAcknowledged,
  setStealthNoticeAcknowledged,
} from '../stealthLaunch';
import { StealthNoticeModal, type StealthLaunchMode } from '../StealthNoticeModal';
import { executeCompleteDataWipe } from '../dataWipeService';
import { auth } from '../firebaseService';
import {
  DEFAULT_BACKEND_URL,
  getBackendBaseUrl,
  setBackendBaseUrl,
  normalizeBackendBaseUrl,
  isValidBackendUrl,
  isObsoleteBackendUrl,
  isCustomBackendUrlEnabled,
  setCustomBackendUrlEnabled,
  wakeupBackendOnStartup,
  getBackendConnectionState,
  diagnoseBackendUrl,
  BackendDiagnosticResult,
  BackendConnectionState,
} from '../backendConfig';
import {
  configureServiceWorkerWisp,
  getDefaultBareUrl,
  getDefaultWispUrl,
} from '../proxyService';
import {
  hashSecurityPin,
  verifySecurityPin,
  getStoredSecurityPinRecord,
  saveHashedSecurityPinToStorage,
} from '../pinSecurity';
import {
  DEFAULT_BING_WALLPAPERS,
  BingWallpaperItem,
  LockWallpaperConfig,
  LockWallpaperMode,
  fetchBingWallpapers,
  getDesktopBingIndex,
  setDesktopBingIndex,
  loadLockWallpaperConfig,
  saveLockWallpaperConfig,
  makeFallbackNatureSvgDataUri,
} from '../bingWallpaperService';
import {
  GLASISPECT_MATERIALS,
  GLASISPECT_MATERIAL_LIST,
  GlasispectMaterialId,
  Glassium6BetaConfig,
  TaskbarVariant as Glassium6TaskbarVariant,
  GlasispectIconStyle as Glassium6IconStyle,
  buildGlasispectSurfaceStyle,
  isGemstoneMaterial,
  loadGlassium6BetaConfig,
  saveGlassium6BetaConfig,
  materialAcousticSynth,
} from '../glasispectMaterialEngine';
import { PINNABLE_APPS_CATALOG } from '../Glassium6BetaOverlay';
import type { NextGenTaskbarLayoutConfig } from '../NextGenTaskbar';
import {
  CURRENT_OS_VERSION,
  CURRENT_OS_BUILD,
  CURRENT_OS_CODENAME,
  applyOtaUpdateAndReload,
} from '../otaUpdateService';
import {
  triggerLiquidGlassWave,
  loadGlasispect2GlassSettings,
  saveGlasispect2GlassSettings,
  Glasispect2GlassSettings,
  DEFAULT_GLASS2_SETTINGS,
  GLASS2_CFG_EVENT,
} from '../LiquidGlassWaveEngine';

const WALLPAPER_KEYS = Object.keys(WALLPAPERS) as Wallpaper[];

type NavCategory = 'system' | 'personalization' | 'apps' | 'accounts';

type SystemSubView = 'main' | 'update' | 'display' | 'sound' | 'power' | 'multitasking' | 'language' | 'aicomponents';
type PersonalizationSubView = 'main' | 'uistyle' | 'surface' | 'accent' | 'wallpaper' | 'glass';
type AccountsSubView = 'main' | 'profile' | 'security';

interface NavItem {
  id: NavCategory;
  labelJa: string;
  labelEn: string;
  icon: string;
  badgeGradient: string;
  iconColor: string;
}

const SIDEBAR_NAV: NavItem[] = [
  {
    id: 'system',
    labelJa: 'システム',
    labelEn: 'System',
    icon: 'Monitor',
    badgeGradient: 'from-sky-500/25 to-cyan-500/10 border-sky-400/25',
    iconColor: 'text-sky-400',
  },
  {
    id: 'personalization',
    labelJa: '個人用設定',
    labelEn: 'Personalization',
    icon: 'Palette',
    badgeGradient: 'from-fuchsia-500/25 to-rose-500/10 border-fuchsia-400/25',
    iconColor: 'text-fuchsia-400',
  },
  {
    id: 'apps',
    labelJa: 'アプリ',
    labelEn: 'Apps',
    icon: 'LayoutGrid',
    badgeGradient: 'from-emerald-500/25 to-teal-500/10 border-emerald-400/25',
    iconColor: 'text-emerald-400',
  },
  {
    id: 'accounts',
    labelJa: 'アカウント',
    labelEn: 'Accounts',
    icon: 'User',
    badgeGradient: 'from-amber-500/25 to-orange-500/10 border-amber-400/25',
    iconColor: 'text-amber-400',
  },
];

interface SystemCard {
  id: SystemSubView;
  titleJa: string;
  titleEn: string;
  descJa: string;
  descEn: string;
  icon: string;
  badgeGradient: string;
  iconColor: string;
}

const SYSTEM_CARDS: SystemCard[] = [
  {
    id: 'update',
    titleJa: 'システムアップデート',
    titleEn: 'System Update',
    descJa: '現在のバージョン、OTA自動検知、更新履歴、キャッシュクリア再起動',
    descEn: 'Current version, OTA auto-detection, release history, and cache-clearing restart',
    icon: 'Download',
    badgeGradient: 'from-sky-500/25 via-cyan-500/15 to-indigo-600/10 border-sky-400/30',
    iconColor: 'text-sky-300',
  },
  {
    id: 'display',
    titleJa: 'ディスプレイと背景',
    titleEn: 'Display & Wallpapers',
    descJa: 'オーロラライブ背景、Golden Sparkle、アイコンサイズ、グリッド整列',
    descEn: 'Live aurora backgrounds, Golden Sparkle, icon sizing, grid alignment',
    icon: 'Monitor',
    badgeGradient: 'from-cyan-500/25 via-sky-500/15 to-blue-600/10 border-cyan-400/30',
    iconColor: 'text-cyan-300',
  },
  {
    id: 'sound',
    titleJa: 'サウンド',
    titleEn: 'Sound',
    descJa: 'マスター音量とシステム効果音のバランス調整',
    descEn: 'Master volume and system sound effects',
    icon: 'Volume2',
    badgeGradient: 'from-emerald-500/25 via-teal-500/15 to-cyan-600/10 border-emerald-400/30',
    iconColor: 'text-emerald-300',
  },
  {
    id: 'power',
    titleJa: '電源・パフォーマンス（Liteモード）',
    titleEn: 'Power, Performance & Lite Mode',
    descJa: 'Liteモード切替、端末性能のローカル判定、画面スリープ・自動ロック',
    descEn: 'Lite Mode toggle, local device profiler, sleep & auto-lock',
    icon: 'BatteryCharging',
    badgeGradient: 'from-amber-500/25 via-orange-500/15 to-yellow-600/10 border-amber-400/30',
    iconColor: 'text-amber-300',
  },
  {
    id: 'multitasking',
    titleJa: 'マルチタスクとタスクバー',
    titleEn: 'Multitasking & Taskbar',
    descJa: 'ウィンドウ左右スナップ整列、タスクバー配置、自動非表示',
    descEn: 'Split window snap, taskbar alignment, auto-hide behavior',
    icon: 'Layers',
    badgeGradient: 'from-violet-500/25 via-indigo-500/15 to-purple-600/10 border-violet-400/30',
    iconColor: 'text-violet-300',
  },
  {
    id: 'language',
    titleJa: '言語と地域',
    titleEn: 'Language & Region',
    descJa: 'システム全体の表示言語とローカライズ設定',
    descEn: 'System display language and regional formatting',
    icon: 'Globe',
    badgeGradient: 'from-blue-500/25 via-indigo-500/15 to-sky-600/10 border-blue-400/30',
    iconColor: 'text-blue-300',
  },
  {
    id: 'aicomponents',
    titleJa: 'AI アシスタント',
    titleEn: 'AI Assistant',
    descJa: 'OS操作の自動実行、応答スタイル、エンジンの接続診断',
    descEn: 'Automated OS actions, response style, and engine diagnostics',
    icon: 'Sparkles',
    badgeGradient: 'from-fuchsia-500/25 via-pink-500/15 to-rose-600/10 border-fuchsia-400/30',
    iconColor: 'text-fuchsia-300',
  },
];

const RESTORED_DEFAULT_LIVE2D_PALETTES: {
  id: AuroraColor;
  labelJa: string;
  labelEn: string;
  descJa: string;
  descEn: string;
  cssGradient: string;
  accentWave: string;
}[] = [
  {
    id: 'golden-sparkle',
    labelJa: 'ゴールデンスパークル',
    labelEn: 'Golden Sparkle',
    descJa: '黄金の光の波・ボケ玉・4方向ダイヤモンドスパークル',
    descEn: 'Volumetric golden waves, warm bokeh orbs & diamond sparkles',
    cssGradient: 'linear-gradient(135deg, #060402 0%, #3b2306 38%, #d97706 74%, #fde047 100%)',
    accentWave: '#fde047',
  },
  {
    id: 'amethyst-cyan-silk',
    labelJa: 'アメジスト & シアンシルク',
    labelEn: 'Amethyst & Cyan Silk',
    descJa: 'マウス連動の S字シルクオーロラ',
    descEn: 'Mouse-reactive S-curve silk aurora',
    cssGradient: 'linear-gradient(135deg, #030712 0%, #0e7490 48%, #4c1d95 100%)',
    accentWave: '#38bdf8',
  },
  {
    id: 'abyssal-deep-ocean',
    labelJa: '深海アビスブルー',
    labelEn: 'Abyssal Deep Ocean',
    descJa: '深海ブルーとアクア発光のシルクウェーブ',
    descEn: 'Abyssal marine blue with glowing aqua silk currents',
    cssGradient: 'linear-gradient(135deg, #010916 0%, #062845 50%, #0284c7 100%)',
    accentWave: '#0ea5e9',
  },
  {
    id: 'polar-emerald-aurora',
    labelJa: '極地エメラルドオーロラ',
    labelEn: 'Polar Emerald Aurora',
    descJa: '極地エメラルドとスカイブルーのオーロラ帯',
    descEn: 'Polar emerald curtains and sky-blue aurora ribbons',
    cssGradient: 'linear-gradient(135deg, #011f18 0%, #059669 50%, #0369a1 100%)',
    accentWave: '#10b981',
  },
  {
    id: 'neon-cyber-dusk',
    labelJa: 'ネオンサイバーダスク',
    labelEn: 'Neon Cyber Dusk',
    descJa: 'サイバーマゼンタ＆ネオンシアンの黄昏',
    descEn: 'Cyber magenta and neon cyan twilight glow',
    cssGradient: 'linear-gradient(135deg, #090418 0%, #701a75 50%, #06b6d4 100%)',
    accentWave: '#e879f9',
  },
  {
    id: 'crimson-rose-nebula',
    labelJa: 'クリムゾンローズ星雲',
    labelEn: 'Crimson Rose Nebula',
    descJa: 'クリムゾンローズ星雲とアンバーシルク',
    descEn: 'Crimson rose nebula with warm amber silk ribbons',
    cssGradient: 'linear-gradient(135deg, #1a0612 0%, #9f1239 50%, #d97706 100%)',
    accentWave: '#f43f5e',
  },
];

const AURORA_PALETTES: {
  id: AuroraColor;
  labelJa: string;
  labelEn: string;
  descJa: string;
  descEn: string;
  cssGradient: string;
  accentWave: string;
}[] = [
  {
    id: 'golden-sparkle',
    labelJa: 'ゴールデンスパークル',
    labelEn: 'Golden Sparkle',
    descJa: '立体的な黄金の光波、暖かいボケ玉、ダイヤモンドの輝き',
    descEn: 'Volumetric golden waves, warm bokeh orbs & diamond starlight sparkles',
    cssGradient: 'linear-gradient(135deg, #060402 0%, #3b2306 38%, #d97706 74%, #fde047 100%)',
    accentWave: '#fde047',
  },
  {
    id: 'cyan-violet',
    labelJa: 'シアン & バイオレットシルク',
    labelEn: 'Cyan & Violet Silk',
    descJa: '深い藍色の夜空にシアンとバイオレットのオーロラ波',
    descEn: 'Deep indigo night with cyan and violet aurora waves',
    cssGradient: 'linear-gradient(135deg, #020617 0%, #0e7490 50%, #4c1d95 100%)',
    accentWave: '#38bdf8',
  },
  {
    id: 'emerald-sky',
    labelJa: '極地エメラルドスカイ',
    labelEn: 'Polar Emerald Sky',
    descJa: '極北のエメラルドカーテンと空色の粒子',
    descEn: 'Northern emerald curtains with sky-blue particles',
    cssGradient: 'linear-gradient(135deg, #022c22 0%, #059669 52%, #0369a1 100%)',
    accentWave: '#34d399',
  },
  {
    id: 'rose-gold',
    labelJa: 'クリムゾンローズゴールド',
    labelEn: 'Crimson Rose Gold',
    descJa: '温かみのあるローズ星雲と琥珀ゴールドのシルク',
    descEn: 'Warm rose nebula with amber gold silk ribbons',
    cssGradient: 'linear-gradient(135deg, #1f1224 0%, #be123c 50%, #d97706 100%)',
    accentWave: '#fb7185',
  },
  {
    id: 'ocean-blue',
    labelJa: '深海オーシャンブルー',
    labelEn: 'Abyssal Ocean Blue',
    descJa: '深海の青と生物発光アクアの潮流',
    descEn: 'Deep marine blue with bioluminescent aqua currents',
    cssGradient: 'linear-gradient(135deg, #020b18 0%, #0369a1 52%, #1d4ed8 100%)',
    accentWave: '#38bdf8',
  },
  {
    id: 'sunset-magenta',
    labelJa: 'サンセットマゼンタ',
    labelEn: 'Sunset Magenta',
    descJa: '黄昏のフューシャと夕焼けの地平線',
    descEn: 'Twilight fuchsia and warm dusk horizon waves',
    cssGradient: 'linear-gradient(135deg, #180628 0%, #a21caf 50%, #e11d48 100%)',
    accentWave: '#e879f9',
  },
  {
    id: 'solar-gold',
    labelJa: 'ソーラーコロナゴールド',
    labelEn: 'Solar Corona Gold',
    descJa: '深宇宙バイオレットに輝く琥珀色のコロナストリーム',
    descEn: 'Radiant amber corona streams over deep violet space',
    cssGradient: 'linear-gradient(135deg, #1a1005 0%, #b45309 50%, #581c87 100%)',
    accentWave: '#facc15',
  },
  {
    id: 'arctic-ice',
    labelJa: 'アークティックアイス',
    labelEn: 'Arctic Crystal Ice',
    descJa: '澄んだ氷河シアンとフロストホワイトの煌めき',
    descEn: 'Crisp glacier cyan and frost-white shimmer',
    cssGradient: 'linear-gradient(135deg, #081426 0%, #0891b2 55%, #bae6fd 100%)',
    accentWave: '#67e8f9',
  },
  {
    id: 'sakura-silk',
    labelJa: 'サクラシルクブリーズ',
    labelEn: 'Sakura Silk Breeze',
    descJa: '夕暮れのプラム色に舞う桜の花びら',
    descEn: 'Floating cherry blossom petals over twilight plum',
    cssGradient: 'linear-gradient(135deg, #1a0b16 0%, #9d174d 52%, #f472b6 100%)',
    accentWave: '#f9a8d4',
  },
  {
    id: 'cyber-grid',
    labelJa: 'サイバーホライズングリッド',
    labelEn: 'Cyber Horizon Grid',
    descJa: '遠近感のあるシンセウェイヴグリッドとネオンオーロラ',
    descEn: 'Perspective synthwave horizon grid with neon aurora',
    cssGradient: 'linear-gradient(135deg, #030712 0%, #1e1b4b 50%, #06b6d4 100%)',
    accentWave: '#22d3ee',
  },
  {
    id: 'starlight-pulse',
    labelJa: 'スターライト星座',
    labelEn: 'Starlight Constellation',
    descJa: '星々を結ぶ星座ノードと深宇宙ウェーブ',
    descEn: 'Connected starlight nodes and deep cosmos waves',
    cssGradient: 'linear-gradient(135deg, #02040a 0%, #1e1b4b 55%, #4f46e5 100%)',
    accentWave: '#a5b4fc',
  },
];

const CLASSIC_LIVE2D_PALETTES: {
  id: AuroraColor;
  labelJa: string;
  labelEn: string;
  descJa: string;
  descEn: string;
  cssGradient: string;
  accentWave: string;
}[] = [
  {
    id: 'classic-aurora-orbs',
    labelJa: 'クラシックオーロラと流星',
    labelEn: 'Classic Aurora & Meteors',
    descJa: '浮遊ボケ玉・オーロラカーテン・流れ星',
    descEn: 'Floating bokeh orbs, aurora curtains, and shooting stars',
    cssGradient: 'linear-gradient(135deg, #030712 0%, #1e1b4b 48%, #0284c7 100%)',
    accentWave: '#38bdf8',
  },
  {
    id: 'classic-synthwave-sun',
    labelJa: 'レトロウェイヴの夕陽',
    labelEn: 'Retrowave Sunset Sun',
    descJa: '80年代風シンセウェイヴ太陽とネオン地平線グリッド',
    descEn: 'Retro synthwave sun over a neon horizon grid',
    cssGradient: 'linear-gradient(135deg, #090014 0%, #701a75 50%, #f43f5e 100%)',
    accentWave: '#f43f5e',
  },
  {
    id: 'classic-deep-ocean',
    labelJa: '生物発光ディープシー',
    labelEn: 'Bioluminescent Deep Sea',
    descJa: '海底に差し込む光の筋と発光バブル',
    descEn: 'Underwater sunbeams and bioluminescent bubbles',
    cssGradient: 'linear-gradient(135deg, #010a14 0%, #0369a1 52%, #0d9488 100%)',
    accentWave: '#2dd4bf',
  },
  {
    id: 'classic-matrix-rain',
    labelJa: 'マトリックス・デジタルレイン',
    labelEn: 'Cyber Matrix Digital Rain',
    descJa: 'サイバーネティック・デジタルコードレイン',
    descEn: 'Cascading cybernetic digital code rain',
    cssGradient: 'linear-gradient(135deg, #010804 0%, #064e3b 55%, #10b981 100%)',
    accentWave: '#34d399',
  },
  {
    id: 'classic-galaxy-vortex',
    labelJa: 'スパイラル銀河渦',
    labelEn: 'Spiral Galaxy Vortex',
    descJa: '回転する銀河スパイラルと星雲コア',
    descEn: 'Rotating spiral galaxy arms and bright nebula core',
    cssGradient: 'linear-gradient(135deg, #020208 0%, #3b0764 52%, #2563eb 100%)',
    accentWave: '#c084fc',
  },
  {
    id: 'classic-crystal-net',
    labelJa: 'リキッドクリスタルネット',
    labelEn: 'Liquid Crystal Network',
    descJa: 'マウス連動クリスタル・ニューラルネットワーク',
    descEn: 'Mouse-interactive crystalline neural network',
    cssGradient: 'linear-gradient(135deg, #030816 0%, #1e3a8a 52%, #06b6d4 100%)',
    accentWave: '#38bdf8',
  },
  {
    id: 'classic-fireflies-forest',
    labelJa: '夜の森と蛍の光',
    labelEn: 'Enchanted Forest Fireflies',
    descJa: '幻想的な夜の森と黄金色に明滅する蛍の光',
    descEn: 'Mystic night forest illuminated by golden fireflies',
    cssGradient: 'linear-gradient(135deg, #02100d 0%, #065f46 55%, #ca8a04 100%)',
    accentWave: '#facc15',
  },
  {
    id: 'classic-plasma-nebula',
    labelJa: 'プラズマボケオーブ',
    labelEn: 'Liquid Plasma Bokeh Orbs',
    descJa: '多色発光プラズマオーブの流体ブレンド',
    descEn: 'Fluid blend of glowing multi-color plasma orbs',
    cssGradient: 'linear-gradient(135deg, #060314 0%, #581c87 50%, #db2777 100%)',
    accentWave: '#e879f9',
  },
];

const SPACE_3D_PRESETS: {
  id: NebulaPreset;
  labelJa: string;
  labelEn: string;
  descJa: string;
  descEn: string;
  cssGradient: string;
  ringColor: string;
}[] = [
  {
    id: 'gargantua',
    labelJa: '3D ガルガンチュア特異点',
    labelEn: '3D Gargantua Singularity',
    descJa: '3D ブラックホール・黄金の相対論的降着円盤と環を持つ惑星',
    descEn: '3D black hole with golden relativistic accretion disk and ringed planet',
    cssGradient: 'linear-gradient(135deg, #000000 0%, #431407 52%, #d97706 100%)',
    ringColor: '#f59e0b',
  },
  {
    id: 'ultraviolet',
    labelJa: '3D コズミック・ウルトラバイオレット',
    labelEn: '3D Cosmic Ultraviolet',
    descJa: '3D ウルトラバイオレット・クエーサー降着円盤と深宇宙星雲',
    descEn: 'Ultraviolet quasar accretion disk and deep cosmic nebula',
    cssGradient: 'linear-gradient(135deg, #030014 0%, #4c1d95 52%, #a855f7 100%)',
    ringColor: '#c084fc',
  },
  {
    id: 'indigo',
    labelJa: '3D ディープインディゴ地平線',
    labelEn: '3D Deep Indigo Horizon',
    descJa: '3D ディープインディゴ・蒼白く輝く事象の地平線',
    descEn: 'Deep indigo event horizon with glowing pale-blue corona',
    cssGradient: 'linear-gradient(135deg, #020617 0%, #1e3a8a 52%, #3b82f6 100%)',
    ringColor: '#60a5fa',
  },
  {
    id: 'cyan-quasar',
    labelJa: '3D シアンクエーサー・ジェット',
    labelEn: '3D Cyan Quasar Jet',
    descJa: '3D シアンクエーサー・高エネルギーシアン光学リング',
    descEn: 'High-energy cyan optical ring and relativistic plasma jet',
    cssGradient: 'linear-gradient(135deg, #020b18 0%, #155e75 52%, #06b6d4 100%)',
    ringColor: '#22d3ee',
  },
  {
    id: 'solar-flare',
    labelJa: '3D ソーラーフレア・コロナ',
    labelEn: '3D Solar Flare Corona',
    descJa: '3D ソーラーフレア・灼熱のコロナプラズマ円盤',
    descEn: 'Scorching solar corona plasma ring and fiery gravitational lens',
    cssGradient: 'linear-gradient(135deg, #1a0505 0%, #7c2d12 52%, #ef4444 100%)',
    ringColor: '#fb923c',
  },
];

interface ShellModeOption {
  id: ShellMode;
  labelJa: string;
  key?: string;
  targetUiStyle?: 'glassium' | 'glasispect-genui' | 'glasispect2-glass' | 'glasispect2-material';
  badgeJa?: string;
  badgeEn?: string;
  labelEn: string;
  descJa: string;
  descEn: string;
  mockupType: 'gl5' | 'glass2' | 'material2' | 'win11' | 'win10' | 'win8' | 'ubuntu' | 'mac' | 'dex' | 'chromeos';
}

const SHELL_MODES: ShellModeOption[] = [
  {
    key: 'glasispect-v1',
    id: 'windows',
    targetUiStyle: 'glassium',
    badgeJa: '初代 UI',
    badgeEn: '1st Gen',
    labelJa: 'Glasispect UI（初代）',
    labelEn: 'Glasispect UI (1st Gen)',
    descJa: 'ソリッドで見やすいウィンドウに、サイドバー・左ドック・上中央ピルのみすりガラスを組み合わせた初代UI',
    descEn: 'Original first-generation UI with crisp solid windows and frosted glass only on sidebars, left dock & top-center pill',
    mockupType: 'gl5',
  },
  {
    key: 'glasispect-genui',
    id: 'windows',
    targetUiStyle: 'glasispect-genui',
    badgeJa: 'GenUI · 初代ベース',
    badgeEn: 'GenUI · 1st Gen Base',
    labelJa: 'Glasispect UI: Generative',
    labelEn: 'Glasispect UI: Generative',
    descJa: '初代 Glasispect UI（ソリッドウィンドウ＋すりガラスサイドバー）をベースに、json-render 駆動の Generative UI をデスクトップ直結で搭載',
    descEn: 'Built on 1st-Gen Glasispect UI with a live desktop Generative UI workspace powered by vercel-labs/json-render',
    mockupType: 'gl5',
  },
  {
    key: 'glasispect2-glass',
    id: 'windows',
    targetUiStyle: 'glasispect2-glass',
    badgeJa: 'Glass 2',
    badgeEn: 'Glass 2',
    labelJa: 'Glasispect UI 2: Glass',
    labelEn: 'Glasispect UI 2: Glass',
    descJa: 'ウィンドウ全体にSVG屈折リキッドガラス・プリズム光沢・Alt透過レンズ（Glass Lens）を適用する光学ガラスUI',
    descEn: 'Dedicated refractive Liquid Glass UI with translucent optical windows, prism edges & Alt-key Glass Lens',
    mockupType: 'glass2',
  },
  {
    key: 'glasispect2-material',
    id: 'windows',
    targetUiStyle: 'glasispect2-material',
    badgeJa: 'Material 2',
    badgeEn: 'Material 2',
    labelJa: 'Glasispect UI 2: Material',
    labelEn: 'Glasispect UI 2: Material',
    descJa: 'ルビー・レザー・ブラッシュメタル質感と音響合成・4辺Smart Hideを備えたマテリアルUI',
    descEn: 'Tactile Ruby, leather & brushed metal surfaces with material acoustics and 4-edge Smart Hide',
    mockupType: 'material2',
  },
  {
    key: 'windows11',
    id: 'windows11',
    labelJa: 'Windows 11',
    labelEn: 'Windows 11',
    descJa: '中央揃えタスクバーとフローティングスタートメニュー',
    descEn: 'Centered taskbar and floating Start menu',
    mockupType: 'win11',
  },
  {
    key: 'windows10',
    id: 'windows10',
    labelJa: 'Windows 10',
    labelEn: 'Windows 10',
    descJa: '左揃えタスクバーとライブタイルスタートメニュー',
    descEn: 'Left-aligned taskbar with live-tile Start menu',
    mockupType: 'win10',
  },
  {
    key: 'windows8',
    id: 'windows8',
    labelJa: 'Windows 8.1',
    labelEn: 'Windows 8.1',
    descJa: 'フルスクリーンスタート画面とライブタイルグリッド',
    descEn: 'Full-screen Start screen with live tile grid',
    mockupType: 'win8',
  },
  {
    key: 'ubuntu',
    id: 'ubuntu',
    labelJa: 'Ubuntu デスクトップ',
    labelEn: 'Ubuntu Desktop',
    descJa: '左垂直ランチャードックと上部アクティビティバー',
    descEn: 'Vertical left dock launcher and top activities bar',
    mockupType: 'ubuntu',
  },
  {
    key: 'mac',
    id: 'mac',
    labelJa: 'macOS',
    labelEn: 'macOS',
    descJa: '上部メニューバー、左上の3色ウィンドウボタン、下部Dock',
    descEn: 'Top menu bar, traffic-light window controls, and bottom Dock',
    mockupType: 'mac',
  },
  {
    key: 'dex',
    id: 'dex',
    labelJa: 'DeX ワークステーション',
    labelEn: 'DeX Workstation',
    descJa: 'デスクトップワークステーション＆アプリランチャー',
    descEn: 'Desktop workstation layout and app launcher',
    mockupType: 'dex',
  },
  {
    key: 'chromeos',
    id: 'chromeos',
    labelJa: 'ChromeOS',
    labelEn: 'ChromeOS',
    descJa: 'ボトムシェルフとアプリランチャー',
    descEn: 'Bottom shelf bar and centered app launcher',
    mockupType: 'chromeos',
  },
];

const DESIGN_ENGINES: {
  id: DesignEngine;
  labelJa: string;
  labelEn: string;
  descJa: string;
  descEn: string;
  cssBg: string;
}[] = [
  {
    id: 'liquid-glass',
    labelJa: 'リキッド屈折ガラス',
    labelEn: 'Liquid Refraction Glass',
    descJa: '屈折と反射を伴う液体ガラスサーフェス',
    descEn: 'Translucent liquid glass surface with dynamic refraction and specular highlights',
    cssBg: 'linear-gradient(135deg, rgba(8,145,178,0.7), rgba(88,28,135,0.7))',
  },
  {
    id: 'windows-mica',
    labelJa: 'フラット・マイカ',
    labelEn: 'Flat Mica Surface',
    descJa: '落ち着いた半透明マイカサーフェス',
    descEn: 'Subtle tinted mica backdrop for clean readability',
    cssBg: 'linear-gradient(135deg, #0f172a, #1e293b)',
  },
  {
    id: 'frosted-blur',
    labelJa: 'フロステッドアクリル',
    labelEn: 'Frosted Acrylic',
    descJa: '高精細すりガラスディープアクリル',
    descEn: 'High-density deep frosted acrylic blur',
    cssBg: 'linear-gradient(135deg, #020617, #172554)',
  },
  {
    id: 'dark-slate',
    labelJa: 'ハイコントラストスレート',
    labelEn: 'Crisp High-Contrast Slate',
    descJa: 'ハイコントラストで明瞭なフラットスレート',
    descEn: 'High-contrast flat slate for crisp clarity',
    cssBg: 'linear-gradient(135deg, #090d16, #000000)',
  },
  {
    id: 'cyberpunk-neon',
    labelJa: 'サイバーパンクネオン',
    labelEn: 'Cyberpunk HUD Neon',
    descJa: '高輝度アクセントラインとダークサーフェス',
    descEn: 'Dark cybernetic surface with high-luminance neon edges',
    cssBg: 'linear-gradient(135deg, #000000, #083344, #064e3b)',
  },
  {
    id: 'miuix-glass',
    labelJa: 'ソフト半透明ガラス',
    labelEn: 'Soft Translucent Glass',
    descJa: '滑らかな透過グラデーションサーフェス',
    descEn: 'Smooth translucent gradient glass surface',
    cssBg: 'linear-gradient(135deg, #312e81, #581c87, #831843)',
  },
];

const PRESET_AVATARS = [
  { id: 'av-1', name: 'Cyber Pilot', icon: 'Bot' },
  { id: 'av-2', name: 'Glass Architect', icon: 'Layers' },
  { id: 'av-3', name: 'Astro Nomad', icon: 'Sparkles' },
  { id: 'av-4', name: 'Pixel Hacker', icon: 'Terminal' },
  { id: 'av-5', name: 'Neon Wave', icon: 'Zap' },
  { id: 'av-6', name: 'Aurora Explorer', icon: 'Compass' },
  { id: 'av-7', name: 'Minimal Slate', icon: 'User' },
  { id: 'av-8', name: 'Retro Gamer', icon: 'Gamepad2' },
];

interface OSUpdateRelease {
  version: string;
  tagColor: string;
  titleJa: string;
  titleEn: string;
  summaryJa: string;
  summaryEn: string;
  changesJa: string[];
  changesEn: string[];
}

const OS_UPDATE_HISTORY: OSUpdateRelease[] = [
  {
    version: '6 U1 FIX 1',
    tagColor: 'bg-emerald-500/30 border-emerald-300/60 text-emerald-100',
    titleJa: 'GlassiumOS 6 U1 FIX 1 — GameHub統合・Flash/Ruffle 0.8.0・GlassBlox Proxy/TGLSC・SVGアイコン刷新',
    titleEn: 'GlassiumOS 6 U1 FIX 1 — GameHub Unification, Flash/Ruffle 0.8.0, GlassBlox Proxy/TGLSC & SVG Icon Refresh',
    summaryJa:
      'GameHub 全7ソース統合と内蔵実画像97.9%化、Ruffle 0.8.0 隔離 Flash プレイヤー、GlassBlox 公式 Web Play の Proxy 経由起動・TGLSC モード・暗号化セッション管理、Material Symbols 生リガチャ完全ゼロ化、LiveClipTrayModal 修正を収録した機能・安定化アップデートです。',
    summaryEn:
      'Feature and stabilization release adding 7-source GameHub unification & 97.9% built-in artwork, isolated Ruffle 0.8.0 Flash playback, GlassBlox Official Web Play Proxy routing with opt-in TGLSC mode & encrypted session vault, zero-leak inline SVG Material Symbols, and LiveClipTrayModal crash fix.',
    changesJa: [
      'GameHub 大規模統合・実画像強化：全7ソースを統合（4,858 → 3,836 カード・642 グループ・最大6ミラー自動切替／手動選択）、内蔵ゲーム実画像 93/95 (97.9%) 適用、高速フィルタ・モバイル2段ヘッダーへ改善',
      'Flash / Ruffle 0.8.0 隔離プレイヤー：バージョン固定 jsDelivr CDN 遅延読込・検証済み直接 SWF 14本（AVM1 10本・SWF9〜10 4本）対応、allow-same-origin 無効 sandbox・Click-to-Play・HTML5 優先ルール実装（セーブはセッション限定）',
      'GlassBlox Proxy 起動 ＆ TGLSC モード：公式 Web Play の OS 内蔵 Proxy（Scramjet / Ultraviolet）経由起動（＋直接開く逃げ道）へ対応。TGLSC 隔離モード切替・ToS グレーゾーン同意モーダル・メモリ既定 / AES-GCM 256bit 暗号化セッション管理・完全消去（ログアウト）を実装',
      'Material Symbols 3 インライン SVG 刷新：残存 30 件の生リガチャ文字列（Browser 29件・WindowFrame 1件）を src/os/materialSymbolMap.tsx 経由のインライン SVG へ置換し、不要な Google Fonts 読込を削除（Stitch 差し替え枠を整備、既存 MaterialSymbols.tsx 60種も維持）',
      '安定性・品質修正：LiveClipTrayModal の isSideDock 未定義エラーを解消し、全プロジェクトの TypeScript・ビルド・Lint をエラー 0 件化',
    ],
    changesEn: [
      'GameHub Unification & Real Artwork: Unified all 7 sources (4,858 → 3,836 cards, 642 groups, up to 6 mirrors with auto/manual failover), upgraded built-in artwork to 93/95 (97.9%), and added single-pass source counts with a responsive mobile header',
      'Flash / Ruffle 0.8.0 Isolated Player: Version-pinned lazy-loaded jsDelivr CDN playback for 14 verified direct SWF titles inside an opaque sandbox (no allow-same-origin) with Click-to-Play and HTML5-outranks-Flash rules (session-only saves)',
      'GlassBlox Proxy Launch & TGLSC Mode: Routed Official Web Play through the built-in OS Proxy Browser (Scramjet / Ultraviolet) with a Direct fallback link, plus opt-in TGLSC isolated sandbox mode, ToS gray-area consent modal, memory-default / AES-GCM 256-bit session vault, and complete logout purge',
      'Material Symbols 3 Inline SVG Refresh: Replaced all 30 remaining raw ligature spans (Browser & WindowFrame) via src/os/materialSymbolMap.tsx, removed the unused Material Symbols webfont link for zero offline leaks, and prepared Stitch SVG override slots',
      'Stability & Quality Fixes: Fixed the undefined isSideDock error in LiveClipTrayModal and brought the entire project to 0 TypeScript, build, and lint errors',
    ],
  },
  {
    version: '6 U1',
    tagColor: 'bg-fuchsia-500/30 border-fuchsia-300/60 text-fuchsia-100',
    titleJa: 'GlassiumOS 6 U1 — GLSL 雲凝結タスクバー・13種 WebGL 光学マテリアル・Glass 2 視認性改善 ＆ マルチOSスキン刷新',
    titleEn: 'GlassiumOS 6 U1 — GLSL Cloud/Fog Taskbar, 13-Material WebGL Optics, Glass 2 Legibility & Multi-OS Shell Refresh',
    summaryJa:
      'Glasispect UI 世代（初代 / Glass 2 / Material 2）、クラウド/フォグ特殊タスクバー、マルチOSスキンとウィンドウ操作性を抜本刷新した大型ビジュアル・光学アップデートです。',
    summaryEn:
      'Major visual and optical desktop refresh upgrading Glasispect UI (Gen 1, Glass 2, Material 2), the volumetric GLSL Cloud/Fog taskbar, multi-OS shell fidelity, and window layering.',
    changesJa: [
      'GLSL クラウド / フォグ凝結タスクバー：FBM ノイズ＋メタボール融合 Fragment Shader により、上下左右の配置辺へカーソルが近づくと周囲の霧・雲の渦が凝結して立体タスクバーを形成し、離れると滑らかに霧散（最大9個のピン留めアプリ・検索/AI/ニュースウィジェット連動）',
      'Glasispect UI 2: Material 光学・音響エンジン：背景透過クリスタル質感＋八角形面取りベベルカットへ刷新し、単一共有 WebGL コンテキストで宝石6種（ルビー・サファイア・エメラルド・アメジスト・ダイヤモンド・アンバーのボロノイ多面体・屈折率 n・RGB色収差・マウス連動十字スパークル）と自然素材7種（鉄・革・石材・水・氷・葉・木）を全ウィンドウ＋タスクバーへリアルタイム描画（0%〜100%乱反射スライダー＆Web Audio素材クリック/擦過音対応）',
      'Glasispect UI 2: Glass 視認性・光学改善：スモークティントと 1px 上端ハイライトで文字コントラストを強化し、屈折歪みを外周ベゼルのみへ限定してタイトルバー上部の伸びバグを解消',
      '初代 Glasispect UI 復活 ＆ マルチOSスキン刷新：初代クラシックタスクバー/スタートメニュー復活、Samsung DeX と ChromeOS の分離、Windows 8/8.1 フラットタスクバー追加、Windows 10/11・macOS・Ubuntu の意匠と Z-index（タスクバー z-600 / メニュー z-690〜760）を全面統一',
      'ウィンドウ自由移動 ＆ 設定UI修正：ウィンドウ Z-index（100〜499）整理によりタスクバー・ドック背面への自由ドラッグ（画面外消失防止付き）に対応し、設定スティッキーヘッダーの「←」戻るボタンとタイトル重なりを解消',
    ],
    changesEn: [
      'Volumetric GLSL Cloud / Fog Taskbar: Real-time FBM noise & metaball condensation shader on all 4 edges with smooth smoke dissipation, up to 9 pinned apps, and Search/AI/News widgets emerging with condensation',
      'Glasispect UI 2: Material WebGL Optics & Acoustics: Translucent crystal blur with octagonal bevel cuts rendering 6 Voronoi gemstones (IOR, RGB prism dispersion, mouse-reactive cross sparkles) and 7 natural physical materials across all windows and taskbar via a shared WebGL context, with 0–100% diffuse light slider and Web Audio click/drag sounds',
      'Glasispect UI 2: Glass Legibility & Refraction Fix: Added high-legibility smoke tinting and crisp 1px top rim highlights while restricting optical distortion to outer edges to eliminate titlebar stretching',
      'Gen 1 Revival & Multi-OS Shell Refresh: Revived classic Gen 1 taskbar/Start Menu, split Samsung DeX and ChromeOS, added Windows 8/8.1 flat taskbar, refined Windows 10/11, macOS, and Ubuntu shells, and unified taskbar/menu Z-index layers',
      'Free Window Drag & Settings Header Fix: Allowed windows to drag freely behind taskbars/docks while preventing off-screen loss, and fixed sticky Settings headers so back arrows never overlap sub-view titles',
    ],
  },
  {
    version: '6 FIX 2',
    tagColor: 'bg-cyan-500/30 border-cyan-300/60 text-cyan-100',
    titleJa: 'GlassiumOS 6 FIX 2 — 9段AIチェーン・セキュリティ強化・音楽/Cast・GlassBlox刷新 ＆ 全面安定化',
    titleEn: 'GlassiumOS 6 FIX 2 — 9-Tier AI Chain, Security Hardening, Music/Cast, GlassBlox & Full Stabilization',
    summaryJa:
      '全10段階のフロントエンド全面改修と本番ビルド最適化を統合した大型安定化・機能アップデートです。セキュリティ境界の厳格化、音楽公式音源照合＆OS常駐Cast、エンタメ・チャット・GitHub実プッシュ、GlassBlox 公式 Web Play ランチャー化、標準アプリ群＆モバイル操作性修正、バックエンドURL/SW検証統一、9段AIフォールバックチェーンを実装しました。',
    summaryEn:
      'Comprehensive stabilization and feature release delivering hardened sandboxes and PIN hashing, exact official music matching & OS-resident Cast, Entertainment/Chat/GitHub API fixes, a zero-cookie GlassBlox Web Play launcher, core app & mobile UX fixes, unified backend/SW validation, a 9-tier AI fallback chain, and faster production builds.',
    changesJa: [
      'セキュリティ最優先改修：内蔵HTMLゲーム・AIプレビューのサンドボックス分離（allow-same-origin除外）、ブラウザ postMessage の送信元オリジン厳密検証、PIN のソルト付き SHA-256 ハッシュ自動移行、バックエンドURL保存前の到達性チェックを実装',
      '音楽・歌詞・OS常駐Cast：検索確定ID＋実尺照合（±4秒）＆カバー除外を全画面適用、同期/非同期歌詞の明確分離とシーク/プログレスバー跳び解消、Cast の OS 常駐化・音楽自動起動・重複排除・ack 確認後停止に対応',
      'エンタメ刷新：検索中のジャンル絞り込み切離し、ダミー Shorts 廃止と YouTube 検索/URL再生統一、ポスター・ヒーロー表示修正、バックエンド未対応時の原因表示＆再試行UIを実装',
      'チャット ＆ GlassiumStudio：チャット専用ログイン画面（リダイレクト移行・新規プロフィール補完・最新50件取得・送信失敗時入力保持）と、GlassiumStudio の GitHub Contents API 実送信・自動保存・ダウンロードを実装',
      'アイコン・和文表示・ウィンドウ/モバイル操作性：未登録アイコン名の生テキスト漏れ修復、和文タイポグラフィ・ラベル視認性向上、ウィンドウ移動クランプとトップバー/ドック除外の最大化セーフエリア計算で電卓やドックの見切れを解消',
      'GlassBlox 公式 Web Play ランチャー化：危険な生 Cookie 入力・平文保存・空 WASM 画面を完全撤去し、起動時の既存セッション自動削除と公式ゲーム検索→公式ページ誘導へ刷新',
      '標準アプリ一括修正：実 QR コード生成（qrcode 導入）、ブラウザ世代管理・タブ履歴分離、ファイル管理のモバイル移動＆容量超過通知、GameHub 事前疎通/SW確認、天気ジオコーディング/24h統一、電卓背面入力遮断、お絵かき座標補正＆自動保存を実装',
      'バックエンド接続＆SW統一：ホスト名ベースの旧URL判定＋バージョン付き自動リセット、カスタムURL明示トグル、Service Worker 側の旧ホスト・非HTTPS拒否と IndexedDB 永続化を実装',
      '9段AIフォールバックチェーン ＆ GenUI分離：BYOK/OpenRouter → バックエンド Gemini → g4f / LLM7 / Pollinations / Kilo・OVH → OpenRouter共有枠 → Puter.js → Chrome Gemini Nano → WebLLM の自動切替（順序/ON-OFF・手動モデル選択・8秒タイムアウト・SSEストリーミング・Think Level制御・日次Usage集計）、GenUI 失敗時自動フォールバック、隔離 HTML/SVG ライブプレビューを実装',
      '本番デプロイ・ビルド最適化：NODE_ENV=production 強制適用、lucide-react 個別アイコン直読、不要添付ファイルの dist 除外と本番サーバーの vite 動的読み込み化によりビルド時間と出力サイズを大幅削減',
    ],
    changesEn: [
      'Security Hardening: Sandboxed HTML games & AI previews without allow-same-origin, strict browser postMessage origin checks, salted SHA-256 PIN migration, and backend URL reachability verification before saving',
      'Music, Lyrics & OS-Resident Cast: Exact track ID + duration (±4s) official matching with cover filtering, synced/unsynced lyric separation, seek/progress bar fixes, and OS-resident Cast with auto-launch, deduplication, and ack-confirmed handoff',
      'Entertainment Overhaul: Decoupled genre filter during search, removed dummy Shorts in favor of unified YouTube search/URL playback, fixed poster/hero display, and added playback error diagnostics with retry',
      'Chat & GlassiumStudio: Dedicated Chat login with redirect auth fallback, auto profile creation, latest-50 message fetch, draft preservation on error, plus real GitHub Contents API push, auto-save, and download in GlassiumStudio',
      'Icons, Typography & Window/Mobile UX: Fixed missing icon text leaks, improved Japanese font stack & label contrast, clamped window dragging, and excluded top bar/dock from maximized work area',
      'GlassBlox Official Web Play Launcher: Removed raw cookie inputs and plaintext storage with automatic legacy session cleanup, transitioning to safe official game search and Web Play launch',
      'Standard Apps Bundle Fix: Real scannable QR codes (qrcode), Browser generation/history isolation, mobile File move & storage quota alerts, GameHub reachability/SW checks, 24h Weather geocoding, Calculator background input guard, and Paint coordinate scaling + auto-save',
      'Unified Backend & Service Worker Validation: Scheme-independent obsolete host migration, explicit custom URL toggle, and strict HTTPS/WSS validation with IndexedDB persistence in sw-proxy.js',
      '9-Tier AI Fallback Chain & GenUI Separation: Configurable 9-tier provider fallback with 8s timeout, SSE streaming, manual model selector, Think Level gating, daily Usage stats, GenUI auto-fallback to chat, and sandboxed HTML/SVG preview',
      'Production Build & Deployment Optimization: Enforced NODE_ENV=production, direct lucide-react icon imports, excluded non-runtime attachments from dist, and lazy-loaded Vite in dev-only server mode',
    ],
  },
  {
    version: '6 FIX 1',
    tagColor: 'bg-cyan-500/25 border-cyan-400/50 text-cyan-200',
    titleJa: 'GlassiumOS 6 FIX 1 — Game Hub 刷新・GlassiumOS Note・GlassiumOS Files ＆ 双方向付箋連携',
    titleEn: 'GlassiumOS 6 FIX 1 — Game Hub Overhaul, GlassiumOS Note, GlassiumOS Files & Bidirectional Stickies',
    summaryJa:
      'Liquid Glass デザインシステムで統一された GlassiumOS Game Hub（10バンド曲線EQ・HRTF立体音響・8ウィジェットオーバーレイ）、スマートシェイプ手書き＆付箋双方向連携対応の GlassiumOS Note、折りたたみ垂直サイドバードック＆4表示モード・アプリ直接連携対応の GlassiumOS Files を搭載した大型機能アップデートです。',
    summaryEn:
      'Feature update introducing the Liquid Glass GlassiumOS Game Hub (10-band Bézier EQ, HRTF 3D audio, 8-widget overlay), GlassiumOS Note with Smart Shape ink & bidirectional sticky sync, and GlassiumOS Files with a collapsible vertical Sidebar Dock, 4 view modes, and direct OS app integration.',
    changesJa: [
      'GlassiumOS Game Hub：3列無限スクロールマーキー、ホバー展開＆詳細モーダル（右下 --os-accent Playボタン）、曲線ライン型10バンドEQ・HRTF立体音響・VC個別ミキサー、8種ウィジェット搭載のゲーム内オーバーレイ、Firebase評価/お気に入り/履歴/セーブ同期を実装（CloudMoon・GameBoyを整理）',
      'GlassiumOS Note：ダッシュボード初期表示、筆圧対応インキ・スマートシェイプ自動補正（1ステップUndo）、チェックリスト、PDF/画像直接注釈、音声メモ、AES-GCMパスワードロック、デスクトップ付箋との双方向転送（📌）を実装',
      'GlassiumOS Files：開閉式Liquid Glass垂直サイドバードック（フォルダタブ間ドラッグ移動・円形ストレージゲージ）、4表示モード＆フォルダ別記憶、SpaceキーQuick Look、PDF/画像をNoteへ・HTML/ZIPをGame Hubへ直接連携、一括リネーム＆Firebase/IndexedDBハイブリッド同期を実装',
      'GlassiumOS 6 新機能として Glasispect UI 2（Glass & Material）、Glasispect UI: Generative、Physilyrics™、Tidal Proxy 公式Hi-Fi音源（自動切替＋FLAC/320kbps）を統合掲載',
    ],
    changesEn: [
      'GlassiumOS Game Hub: 3-column infinite marquee, hover-expand cards & detail modal, 10-band Bézier EQ with HRTF 3D audio & VC mixer, 8-widget in-game overlay, and Firebase ratings/favorites/history/cloud saves',
      'GlassiumOS Note: Dashboard home, pressure ink & Smart Shape recognition (1-step Undo), checklists, PDF/Image annotation, voice memos, AES-GCM password lock, and bidirectional sticky note sync',
      'GlassiumOS Files: Collapsible vertical Liquid Glass Sidebar Dock with drag-and-drop folder tabs, 4 view modes with per-folder memory, Spacebar Quick Look, direct Note/Game Hub integration, inline Batch Rename, and Firebase/IndexedDB hybrid sync',
      'Highlights all GlassiumOS 6 flagship features including Glasispect UI 2 (Glass & Material), Glasispect UI: Generative, Physilyrics™, and Tidal Proxy Official Hi-Fi Audio',
    ],
  },
  {
    version: '6',
    tagColor: 'bg-sky-500/20 border-sky-400/45 text-sky-200',
    titleJa: 'GlassiumOS 6 — Glasispect UI 2・Generative UI・Physilyrics™・Tidal Proxy Hi-Fi ＆ Hybrid AI',
    titleEn: 'GlassiumOS 6 — Glasispect UI 2, Generative UI, Physilyrics™, Tidal Proxy Hi-Fi & Hybrid AI',
    summaryJa:
      'Three.js 3Dクリスタル起動演出、Glasispect UI 2（Glass / Material）、初代ベースの Glasispect UI: Generative、Tidal Proxy 公式Hi-Fi音源（複数ノード自動切替・320kbps/FLAC切替・Invidious/Pipedフォールバック）、Glassium Physilyrics™物理歌詞、ステルス起動、Hybrid AIエンジンを搭載したメジャーアップデートです。',
    summaryEn:
      'Major release introducing the Three.js 3D crystalline boot sequence, Glasispect UI 2 (Glass & Material), Glasispect UI: Generative, Tidal Proxy Official Hi-Fi Audio (multi-node failover & FLAC/320kbps), Glassium Physilyrics™, Stealth Launch, and Hybrid BYOK + Puter.js AI.',
    changesJa: [
      'Three.js による3Dクリスタルロゴ回転→「GlassiumOS」出現→ネオンブルー「6」上昇の起動アニメーションを搭載',
      '「Glasispect UI 2: Glass / Material」に加え、初代 Glasispect UI をベースにした別スタイル「Glasispect UI: Generative」を搭載',
      'ミュージックアプリに物理歌詞エンジン「Glassium Physilyrics™」と、Tidal Proxy 公式Hi-Fi音源（公開ノード自動切替・カスタムURL・FLAC/320kbps・Invidious/Pipedフォールバック）を実装',
      '漆黒OOBEに9種の象徴テクスチャカード・ライブプレビュー・溶け込み変身演出、段階的デスクトップ起動＆端末自動判別通知を実装',
      'ステルス起動（about:blank / blob://・タブ偽装）と Hybrid AI（OpenRouter/Groq/Gemini BYOK＋Puter.js）を追加',
    ],
    changesEn: [
      'Added Three.js 3D crystalline boot splash with revolving prism, GlassiumOS wordmark, and rising neon-blue "6"',
      'Added Glasispect UI 2 (Glass & Material) alongside Glasispect UI: Generative built on the original Glasispect UI foundation',
      'Built Glassium Physilyrics™ and Tidal Proxy Official Hi-Fi Audio (multi-node auto-failover, custom URL, 320kbps/FLAC toggle, and Invidious/Piped fallback)',
      'Rebuilt pitch-black OOBE with textured UI cards, live miniature preview, dissolve morph, and staged startup choreography',
      'Added Stealth Launch (about:blank / blob:// + Tab Cloaking) and Hybrid BYOK + Puter.js AI',
    ],
  },
  {
    version: 'u5',
    tagColor: 'bg-cyan-500/20 border-cyan-400/40 text-cyan-300',
    titleJa: 'GlassiumOS 5 u5（最終ブラッシュアップ版）— OTAアップデート ＆ UI精密調整',
    titleEn: 'GlassiumOS 5 u5 (Final Polish) — OTA Auto-Update, Backend Stability & Pure Single-Language UI',
    summaryJa:
      'Render 新バックエンド（https://backend-fnys.onrender.com）への一元接続、起動時 /health 自動スリープ解除、OTA自動バージョン検知、Super Island 背景ディミング、アイコン＆プレイヤーUI修正を統合しました。',
    summaryEn:
      'Unifies Render backend connectivity, startup wakeup probe, OTA version detection with Super Island & Notification Center alerts, background dimming, and refined icon and music player layouts.',
    changesJa: [
      'デスクトップアイコンのアプリ名ラベルを最大2行折り返し（line-clamp-2）に変更し、「...」による文字切れを解消',
      'Glassium Groove（ミュージック）ミニプレイヤー内の「歌詞・翻訳」「設定」ボタンに折り返し防止を適用',
      'Super Island 展開時に背景全体をわずかに暗く（backdrop-brightness-75）して視認性を向上',
      'public/version.json による OTA 自動バージョン検知、Super Island＆通知センター自動通知、Service Workerキャッシュクリア再起動アップデートを実装',
      'VITE_BACKEND_URL 一元管理、起動時 /health 自動ウェイクアップ、単一言語表示統一、u1〜u5 更新履歴を収録',
    ],
    changesEn: [
      'Wrapped desktop icon labels to up to 2 lines (line-clamp-2) to eliminate ellipsis truncation',
      'Applied whitespace-nowrap to Lyrics and Settings buttons inside the Glassium Groove mini-player',
      'Dimmed the backdrop behind expanded Super Island panels (backdrop-brightness-75) for clearer focus',
      'Added OTA version detection via public/version.json, Super Island & Notification Center alerts, and cache-clearing restart updates',
      'Centralized VITE_BACKEND_URL, startup /health wakeup, strict single-language UI, and full u1–u5 release history',
    ],
  },
  {
    version: 'u4 Fix 1',
    tagColor: 'bg-fuchsia-500/20 border-fuchsia-400/40 text-fuchsia-300',
    titleJa: 'GlassiumOS 5 u4 Fix 1 — 24bit動的テーマ・フル尺音楽 ＆ プロキシ修正',
    titleEn: 'GlassiumOS 5 u4 Fix 1 — 24-Bit Dynamic Theme, Full Music Stream & Proxy Fixes',
    summaryJa:
      '壁紙連動の24bit連続カラー抽出、ミュージックのフル尺再生と歌詞同期改善、Ultraviolet XOR復号修正、Renderコールドスタート耐性、認証/初期設定UXを大幅に修正しました。',
    summaryEn:
      'Delivered continuous 24-bit dynamic theme extraction, full-length music streaming with synced lyrics, Ultraviolet XOR codec fixes, Render cold-start tolerance, and Glassblox / setup improvements.',
    changesJa: [
      'テーマ＆アクセントカラーの24bit自由選択・連続スペクトラム・Liquid Glass ガラス色反映に対応',
      'ミュージックの30秒制限フォールバック（Piped / Invidious / SoundCloud 経由のフル尺ストリーム）と単語単位歌詞同期・ピル非表示に対応',
      '独自ドメインルート（base: /・/sw-proxy.js）対応、X-Frame-Options/CSP除去、詳細エラー診断を実装',
      'Guest ログイン時の初期設定スキップ・初期設定中の自動スリープ無効・アバターアップロード・Glassblox 2.5Dアイコン＆アカウントデータ消去（PIN確認付き）を追加',
    ],
    changesEn: [
      'Added free 24-bit theme/accent color picker, continuous spectrum slider, and Liquid Glass surface tinting',
      'Implemented full-length music stream fallback via Piped / Invidious / SoundCloud with word-by-word lyric sync and dismissible pills',
      'Fixed root domain SW proxy paths, stripped X-Frame-Options/CSP headers, and added detailed connection error diagnostics',
      'Fixed Guest login setup loop, disabled auto-sleep during setup, added avatar upload, Glassblox 2.5D client UI, and PIN-protected data erase',
    ],
  },
  {
    version: 'u4',
    tagColor: 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300',
    titleJa: 'GlassiumOS 5 u4 — ミュージック刷新・雨雲レーダー・Office スイート ＆ Store',
    titleEn: 'GlassiumOS 5 u4 — Music Overhaul, Weather Radar, Office Suite & App Store',
    summaryJa:
      '歌詞自動翻訳付きミュージック、天気アプリの雨雲レーダー、Glassium Office スイート、Sonic 3D 音響エンジン、GlassiumOS 6 future BETA（物理マテリアル・Dock）を追加しました。',
    summaryEn:
      'Introduced Music playlist import & dual-language lyrics, precipitation Weather radar, Glassium Office Suite, Sonic 3D audio engine, and GlassiumOS 6 future BETA materials.',
    changesJa: [
      'ミュージックアプリを刷新し、プレイリスト取込・カラオケガイド翻訳・Dynamic Island ミニプレイヤー連動を搭載',
      '天気＆カレンダーに48時間雨雲レーダーマップと都市検索を追加',
      'Glassium Sheet / Stage / Note（Office スイート）、App Store、Sonic 3D イコライザー、TSX ランナー・Studio を搭載',
      'Bing 日替わり自然壁紙（マルチCDN）とロック画面壁紙カスタマイズ、Glasispect UI 2 物理マテリアル＆音響エンジン（BETA）を追加',
    ],
    changesEn: [
      'Overhauled Music with playlist import, karaoke lyric translation guide, and Dynamic Island mini-player integration',
      'Added 48-hour precipitation radar map and city lookup across Weather and Calendar',
      'Added Glassium Office Suite (Sheet/Stage/Note), App Store, Sonic 3D equalizer studio, and TSX Runner/Studio',
      'Added multi-CDN Bing daily nature wallpapers, lock screen wallpaper modes, and GlassiumOS 6 future BETA material & acoustic studio',
    ],
  },
  {
    version: 'u3',
    tagColor: 'bg-sky-500/20 border-sky-400/40 text-sky-300',
    titleJa: 'GlassiumOS 5 u3 — Dynamic World 環境連動壁紙 ＆ ウィンドウ管理強化',
    titleEn: 'GlassiumOS 5 u3 — Dynamic World Wallpaper & Window Management',
    summaryJa:
      '時間・天候・季節・風・積雪とリアルタイム連動する Dynamic World ライブ壁紙、トップフローティングピル、タイル記憶グループを実装しました。',
    summaryEn:
      'Added time/weather/season-reactive Dynamic World live wallpaper, auto-hide top floating pill bar, and window tile group memory.',
    changesJa: [
      '場所・地形（都市/郊外平原/山岳）・全12種天候・積雪量・時間帯が変化する Dynamic World ライブ壁紙を搭載',
      'ウィンドウのマルチデスクトップ状態保存とタイルグループ記憶（⌘K Spotlight・50/50スナップ）を実装',
      '画面上部センサーによる自動表示トップピルバー（音楽・タイマー・クイックコマンド）を追加',
    ],
    changesEn: [
      'Launched Dynamic World live wallpaper adapting terrain, 12 weather states, snow depth, wind, and sun/moon cycles',
      'Upgraded window state persistence, Spotlight palette (⌘K), and tile group memory',
      'Added auto-reveal top floating pill bar with quick Spotlight, Timer, and Now Playing controls',
    ],
  },
  {
    version: 'u2',
    tagColor: 'bg-indigo-500/20 border-indigo-400/40 text-indigo-300',
    titleJa: 'GlassiumOS 5 u2 — デスクトップ整列・Bing壁紙 ＆ ロック画面刷新',
    titleEn: 'GlassiumOS 5 u2 — Desktop Grid Snap, Bing Wallpapers & Lock Screen',
    summaryJa:
      'デスクトップアイコン位置の自由配置とグリッドスナップ、サイズ切替、3D深度ロックスクリーン時計・自動ロック設定を導入しました。',
    summaryEn:
      'Added persistent desktop icon positioning, grid snap & icon sizes, 3D depth lock screen clock styles, and auto-lock timeout.',
    changesJa: [
      'デスクトップアイコンのドラッグ配置記憶・グリッドスナップ・アイコンサイズ（小/中/大）切替に対応',
      'Glassium Depth・Windows Hello・Ambient Glass など複数のロック画面＆スリープ時計スタイルを追加',
      'Golden Sparkle や復刻 Live2D・3D ブラックホール背景など多数のライブ壁紙コレクションを収録',
    ],
    changesEn: [
      'Added persistent desktop icon coordinates, grid snap, and Small/Medium/Large icon presets',
      'Introduced Depth, Windows Hello, Minimal, and Ambient Glass lock screen and sleep clock layouts',
      'Expanded wallpaper library with Golden Sparkle, restored Live2D aurora ribbons, and 3D cosmic shaders',
    ],
  },
  {
    version: 'u1',
    tagColor: 'bg-slate-500/20 border-slate-400/40 text-slate-300',
    titleJa: 'GlassiumOS 5 u1 — GlasispectUI 初回メジャーリリース',
    titleEn: 'GlassiumOS 5 u1 — Initial Major Release with GlasispectUI',
    summaryJa:
      'ブラウザ上で動作する次世代デスクトップ環境 GlassiumOS 5 の基盤となる GlasispectUI、8種OSレイアウト、初期セットアップウィザード、標準アプリ群を公開しました。',
    summaryEn:
      'Launched GlassiumOS 5 featuring GlasispectUI liquid glass surfaces, 8 switchable OS shell layouts, initial setup wizard, and core productivity/media apps.',
    changesJa: [
      'Liquid Refraction Glass をはじめとする6種のサーフェスマテリアルエンジンと詳細光学パラメータを実装',
      'GlasispectUI・Windows 11/10/8.1・macOS・Ubuntu・DeX・ChromeOS の8種デスクトップシェル切替を搭載',
      'プロキシ内蔵ブラウザ・ファイルエクスプローラー・ターミナル・メモ帳・電卓・ゲーム・AIアシスタント等の中核アプリ群を構築',
    ],
    changesEn: [
      'Built 6 surface material engines including Liquid Refraction Glass with live blur, radius, opacity, and refraction sliders',
      'Shipped 8 instant-switch OS shell layouts (GlasispectUI, Windows 11/10/8.1, macOS, Ubuntu, DeX, ChromeOS)',
      'Delivered core suite including built-in Browser, File Explorer, Terminal, Editor, Calculator, Games, and AI Assistant',
    ],
  },
];

function ToggleSwitch({
  checked,
  onChange,
  disabled = false,
}: {
  checked: boolean;
  onChange: (val: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-200 ease-in-out focus:outline-none ${
        checked ? 'bg-[var(--os-accent)]' : 'bg-slate-400/50 dark:bg-white/20'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
          checked ? 'translate-x-5' : 'translate-x-0.5'
        } my-0.5`}
      />
    </button>
  );
}

function CustomSlider({
  min,
  max,
  step = 1,
  value,
  onChange,
  label,
  valueText,
}: {
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (val: number) => void;
  label?: string;
  valueText?: string;
}) {
  return (
    <div className="space-y-1.5">
      {label && (
        <div className="flex justify-between text-xs">
          <span className="font-semibold opacity-90">{label}</span>
          <span className="font-mono text-[var(--os-accent)] font-bold">{valueText ?? value}</span>
        </div>
      )}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="glass-slider w-full cursor-pointer"
      />
    </div>
  );
}

function ShellMockupDiagram({ type }: { type: ShellModeOption['mockupType'] }) {
  if (type === 'gl5') {
    return (
      <div
        className="w-full h-16 p-2 flex flex-col justify-between overflow-hidden relative"
        style={{ background: 'linear-gradient(135deg, #020617 0%, #0f172a 100%)' }}
      >
        <div className="self-center w-28 h-8 rounded-md bg-slate-900 border border-white/15 p-1 flex gap-1 relative">
          <div className="absolute -top-1 left-1/2 -translate-x-1/2 w-6 h-1 rounded-full bg-white/60" />
          <div className="w-6 rounded bg-white/15 backdrop-blur-sm border border-white/20 p-0.5 flex flex-col gap-0.5">
            <div className="h-1 w-full bg-cyan-400/80 rounded-sm" />
            <div className="h-1 w-3/4 bg-white/35 rounded-sm" />
          </div>
          <div className="flex-1 flex flex-col justify-between py-0.5">
            <div className="h-1 w-4/5 bg-white/35 rounded-sm" />
            <div className="h-1 w-3/5 bg-white/20 rounded-sm" />
          </div>
        </div>
        <div className="w-full h-3 bg-slate-950/90 border-t border-white/15 flex items-center justify-between px-2">
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 rounded-sm bg-cyan-400" />
            <div className="w-10 h-1 bg-cyan-400/50" />
          </div>
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 border-t border-cyan-400 bg-white/20" />
            <div className="w-2 h-2 bg-white/20" />
          </div>
          <div className="w-4 h-1 bg-white/30" />
        </div>
      </div>
    );
  }

  if (type === 'glass2') {
    return (
      <div
        className="w-full h-16 p-2 flex flex-col justify-between overflow-hidden relative"
        style={{
          background:
            'linear-gradient(135deg, #0ea5e9 0%, #6366f1 52%, #ec4899 100%)',
        }}
      >
        <div
          className="self-center w-28 h-8 rounded-xl bg-white/20 backdrop-blur-md border border-white/65 p-1.5 flex flex-col justify-between"
          style={{
            boxShadow:
              'inset 0 1px 1px rgba(255,255,255,0.85), -1.5px 0 0 rgba(56,189,248,0.8), 1.5px 0 0 rgba(244,114,182,0.8)',
          }}
        >
          <div className="h-1 w-1/2 rounded-full bg-white/85" />
          <div className="flex gap-1">
            <div className="h-2.5 flex-1 rounded-md bg-white/25 border border-white/35" />
            <div className="h-2.5 flex-1 rounded-md bg-white/18 border border-white/30" />
          </div>
        </div>
        <div className="self-center w-24 h-2.5 rounded-full bg-white/25 border border-white/60 flex items-center justify-center gap-1.5 px-2">
          <div className="w-1.5 h-1.5 rounded-full bg-white" />
          <div className="w-1.5 h-1.5 rounded-full bg-sky-200" />
          <div className="w-1.5 h-1.5 rounded-full bg-pink-200" />
        </div>
      </div>
    );
  }

  if (type === 'material2') {
    return (
      <div
        className="w-full h-16 p-2 flex flex-col justify-between overflow-hidden relative"
        style={{
          background:
            'linear-gradient(135deg, #4c0519 0%, #9f1239 55%, #e11d48 100%)',
        }}
      >
        <div className="self-center w-28 h-8 rounded-xl bg-rose-950/75 border border-rose-300/35 p-1.5 flex flex-col justify-between">
          <div className="h-1 w-2/3 rounded-full bg-rose-200/80" />
          <div className="h-2 w-full rounded bg-rose-400/25" />
        </div>
        <div className="self-center w-24 h-2.5 rounded-full bg-rose-950/85 border border-rose-300/40 flex items-center justify-center gap-1.5 px-2">
          <div className="w-1.5 h-1.5 rounded-full bg-rose-400" />
          <div className="w-1.5 h-1.5 rounded-full bg-white/70" />
          <div className="w-1.5 h-1.5 rounded-full bg-amber-200/70" />
        </div>
      </div>
    );
  }

  if (type === 'win11') {
    return (
      <div
        className="w-full h-16 p-2 flex flex-col justify-between overflow-hidden relative"
        style={{ background: 'linear-gradient(135deg, #0c4a6e 0%, #1e3a8a 100%)' }}
      >
        <div className="self-center w-24 h-8 rounded bg-slate-900/90 p-1 flex flex-col justify-between">
          <div className="grid grid-cols-4 gap-0.5">
            <div className="w-2 h-1.5 rounded bg-sky-400/80" />
            <div className="w-2 h-1.5 rounded bg-violet-400/80" />
            <div className="w-2 h-1.5 rounded bg-emerald-400/80" />
            <div className="w-2 h-1.5 rounded bg-amber-400/80" />
          </div>
        </div>
        <div className="w-full h-3 bg-slate-950/80 flex items-center justify-center gap-1.5 px-2">
          <div className="w-2.5 h-2 bg-sky-400" />
          <div className="w-2 h-2 bg-white/40" />
          <div className="w-2 h-2 bg-white/40" />
        </div>
      </div>
    );
  }

  if (type === 'win10') {
    return (
      <div
        className="w-full h-16 p-2 flex flex-col justify-between overflow-hidden relative"
        style={{ background: 'linear-gradient(135deg, #090d16 0%, #172554 100%)' }}
      >
        <div className="w-20 h-9 bg-zinc-900 p-1 grid grid-cols-2 gap-1">
          <div className="bg-blue-600/80" />
          <div className="bg-cyan-600/80" />
          <div className="bg-emerald-600/80" />
          <div className="bg-purple-600/80" />
        </div>
        <div className="w-full h-3 bg-black flex items-center justify-start gap-1 px-1.5">
          <div className="w-2.5 h-2.5 bg-blue-500" />
          <div className="w-8 h-2 bg-white/15" />
          <div className="w-2 h-2 bg-white/40" />
        </div>
      </div>
    );
  }

  if (type === 'win8') {
    return (
      <div
        className="w-full h-16 p-2 flex flex-col justify-between overflow-hidden relative"
        style={{ background: 'linear-gradient(135deg, #042f2e 0%, #065f46 100%)' }}
      >
        <div className="w-full h-full grid grid-cols-4 gap-1 p-0.5">
          <div className="bg-teal-600 p-0.5 font-mono text-[6px] text-white">Mail</div>
          <div className="bg-purple-600 p-0.5 font-mono text-[6px] text-white">Store</div>
          <div className="bg-blue-600 p-0.5 font-mono text-[6px] text-white">Photos</div>
          <div className="bg-amber-600 p-0.5 font-mono text-[6px] text-white">Music</div>
        </div>
      </div>
    );
  }

  if (type === 'ubuntu') {
    return (
      <div
        className="w-full h-16 p-1 flex overflow-hidden relative"
        style={{ background: 'linear-gradient(135deg, #2b0922 0%, #7c2d12 100%)' }}
      >
        <div className="w-4 h-full bg-black/60 flex flex-col items-center py-1 gap-1">
          <div className="w-2.5 h-2.5 bg-orange-500" />
          <div className="w-2 h-2 bg-white/40" />
          <div className="w-2 h-2 bg-white/40" />
        </div>
        <div className="flex-1 flex flex-col justify-between p-1">
          <div className="w-full h-2.5 bg-black/50 flex items-center justify-between px-1">
            <span className="text-[6px] text-orange-300 font-mono">Activities</span>
            <span className="text-[6px] text-white/70">16:45</span>
          </div>
        </div>
      </div>
    );
  }

  if (type === 'mac') {
    return (
      <div
        className="w-full h-16 p-1 flex flex-col justify-between overflow-hidden relative"
        style={{ background: 'linear-gradient(135deg, #3b0764 0%, #881337 100%)' }}
      >
        <div className="w-full h-2.5 bg-black/50 px-1.5 flex items-center justify-between">
          <div className="flex items-center gap-1">
            <div className="w-1.5 h-1.5 rounded-full bg-rose-500" />
            <div className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          </div>
          <span className="text-[6px] text-white/70 font-mono">Finder</span>
        </div>
        <div className="self-center w-28 h-3 rounded-full bg-white/25 flex items-center justify-center gap-1.5 px-2 mb-0.5">
          <div className="w-2 h-2 rounded-full bg-sky-400" />
          <div className="w-2 h-2 rounded-full bg-rose-400" />
          <div className="w-2 h-2 rounded-full bg-amber-400" />
          <div className="w-2 h-2 rounded-full bg-emerald-400" />
        </div>
      </div>
    );
  }

  if (type === 'dex') {
    return (
      <div
        className="w-full h-16 p-1.5 flex flex-col justify-between overflow-hidden relative"
        style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1d4ed8 100%)' }}
      >
        <div className="flex-1" />
        <div className="w-full h-3 bg-black/60 flex items-center justify-between px-1.5">
          <div className="flex items-center gap-1">
            <div className="w-2.5 h-2.5 bg-blue-500" />
            <div className="w-2 h-2 bg-white/40" />
          </div>
          <div className="text-[6px] text-blue-200 font-mono">DeX</div>
        </div>
      </div>
    );
  }

  if (type === 'chromeos') {
    return (
      <div
        className="w-full h-16 p-1.5 flex flex-col justify-between overflow-hidden relative"
        style={{ background: 'linear-gradient(135deg, #1e1b4b 0%, #4c1d95 100%)' }}
      >
        <div className="flex-1" />
        <div className="self-center w-32 h-3.5 rounded-full bg-black/60 flex items-center justify-between px-2">
          <div className="w-2.5 h-2.5 rounded-full bg-purple-400" />
          <div className="flex gap-1">
            <div className="w-2 h-2 rounded-full bg-white/40" />
            <div className="w-2 h-2 rounded-full bg-white/40" />
          </div>
          <div className="w-2.5 h-2.5 rounded-full bg-sky-400" />
        </div>
      </div>
    );
  }

  return null;
}

export function SettingsApp() {
  const {
    wallpaper,
    setWallpaper,
    customWallpapers,
    addCustomWallpaper,
    selectedCustomId,
    setSelectedCustomId,
    theme,
    themeMode,
    setThemeMode,
    accentColor,
    setAccentColor,
    customThemeHex,
    setCustomThemeHex,
    darkModeColorHex,
    setDarkModeColorHex,
    lightModeColorHex,
    setLightModeColorHex,
    isWallpaperBright,
    activeThemeRgb,
    resolvedAccentHex,
    resolvedAccentRgb,
    language,
    setLanguage,
    uiStyle,
    setUiStyle,
    shellMode,
    setShellMode,
    designEngine,
    setDesignEngine,
    nebulaPreset,
    setNebulaPreset,
    lockScreenStyle,
    setLockScreenStyle,
    sleepClockStyle,
    setSleepClockStyle,
    sleepBackground,
    setSleepBackground,
    clockPosition,
    setClockPosition,
    blurAmount,
    setBlurAmount,
    cornerRadius,
    setCornerRadius,
    transparency,
    setTransparency,
    glassWobble,
    setGlassWobble,
    auroraColor,
    setAuroraColor,
    auroraSpeed,
    setAuroraSpeed,
    auroraIntensity,
    setAuroraIntensity,
    auroraParticles,
    setAuroraParticles,
    volume,
    setVolume,
    soundEnabled,
    setSoundEnabled,
    playSound,
    user,
    setUser,
    lockSystem,
    installedApps,
    openApp,
    addNotification,
    snapAllWindows5050,
    taskbarAlign,
    setTaskbarAlign,
    autoHideTaskbar,
    setAutoHideTaskbar,
    shellLayout,
    setDockEdge,
    setDockHideMode,
    setDockFloating,
    shellSyncStatus,
    shellSyncEnabled,
    setShellSyncEnabled,
    shellLastSyncedAt,
    shellSyncAccountEmail,
    shellSyncErrorCode,
    syncShellSettingsNow,
    desktopIconSize,
    setDesktopIconSize,
    gridSnapEnabled,
    setGridSnapEnabled,
    resetDesktopIconPositions,
    autoLockMinutes,
    setAutoLockMinutes,
    wakeLockState,
    setWakeLockManualHold,
    updateWakeLockPolicy,
    retryWakeLock,
    otaStatus,
    refreshOtaStatus,
    liteMode,
    setLiteMode,
    devicePerformance,
    refreshDevicePerformance,
    isMobileUI,
    isRealMobileDevice,
    mobilePreviewEnabled,
    setMobilePreviewEnabled,
    mobileOsMode,
    setMobileOsMode,
    setMobileOobeOpen,
  } = useOS();

  const isLight = theme === 'light';
  const [dynWorldCfg, setDynWorldCfg] = useState<DynamicWorldWallpaperConfig>(() => loadDynamicWorldConfig());
  const updateDynWorld = (patch: Partial<DynamicWorldWallpaperConfig>) => {
    setDynWorldCfg((prev) => {
      const next = { ...prev, ...patch };
      saveDynamicWorldConfig(next);
      return next;
    });
  };
  const [activeCategory, setActiveCategory] = useState<NavCategory>('system');
  const [navDockMode, setNavDockMode] = useState<'side' | 'bottom'>('side');
  const [systemSubView, setSystemSubView] = useState<SystemSubView>('main');
  const [personalSubView, setPersonalSubView] = useState<PersonalizationSubView>('main');
  const [accountsSubView, setAccountsSubView] = useState<AccountsSubView>('main');
  const [expandedReleaseVersion, setExpandedReleaseVersion] = useState<string>('6 U1 FIX 1');
  const [checkingOta, setCheckingOta] = useState(false);
  const [applyingOta, setApplyingOta] = useState(false);
  const [stealthCfg, setStealthCfg] = useState<StealthCloakConfig>(() => loadStealthCloakConfig());
  const [stealthStatusMsg, setStealthStatusMsg] = useState<string | null>(null);
  const [stealthNoticeOpen, setStealthNoticeOpen] = useState(false);
  const [pendingStealthMode, setPendingStealthMode] = useState<StealthLaunchMode>('about-blank');
  const [stealthAckVersion, setStealthAckVersion] = useState(0);
  const [aiProviderCfg, setAiProviderCfg] = useState<AIProviderConfig>(() => loadAIProviderConfig());
  const [aiConfigSaved, setAiConfigSaved] = useState(false);

  useEffect(() => {
    const onOpenSystemUpdate = () => {
      setActiveCategory('system');
      setSystemSubView('update');
      void refreshOtaStatus();
    };
    window.addEventListener('glassium-open-system-update', onOpenSystemUpdate);
    return () => window.removeEventListener('glassium-open-system-update', onOpenSystemUpdate);
  }, [refreshOtaStatus]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const lockWallpaperInputRef = useRef<HTMLInputElement>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  // Bing Daily Wallpaper & Lock Screen Wallpaper state
  const [bingList, setBingList] = useState<BingWallpaperItem[]>(DEFAULT_BING_WALLPAPERS);
  const [desktopBingIdx, setDesktopBingIdxState] = useState<number>(() => getDesktopBingIndex());
  const [lockWallCfg, setLockWallCfg] = useState<LockWallpaperConfig>(() =>
    loadLockWallpaperConfig()
  );

  useEffect(() => {
    let active = true;
    fetchBingWallpapers()
      .then((items) => {
        if (active && Array.isArray(items) && items.length > 0) {
          setBingList(items);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onLockWallChanged = () => setLockWallCfg(loadLockWallpaperConfig());
    const onDesktopBingChanged = () => setDesktopBingIdxState(getDesktopBingIndex());
    window.addEventListener('glassium-lock-wallpaper-changed', onLockWallChanged);
    window.addEventListener('glassium-desktop-bing-changed', onDesktopBingChanged);
    return () => {
      window.removeEventListener('glassium-lock-wallpaper-changed', onLockWallChanged);
      window.removeEventListener('glassium-desktop-bing-changed', onDesktopBingChanged);
    };
  }, []);

  const updateLockWallpaper = (patch: Partial<LockWallpaperConfig>) => {
    const next: LockWallpaperConfig = { ...lockWallCfg, ...patch };
    setLockWallCfg(next);
    saveLockWallpaperConfig(next);
  };

  // Glasispect UI 2: Material, Icon Styles & unified shellLayout taskbar/dock state
  const [betaCfg, setBetaCfg] = useState<Glassium6BetaConfig>(() => loadGlassium6BetaConfig());
  const nextGenBarCfg: NextGenTaskbarLayoutConfig = {
    position: shellLayout.dockEdge,
    hideMode: shellLayout.hideMode,
    floating: shellLayout.floating,
  };
  const [matPreviewPos, setMatPreviewPos] = useState<{ x: number; y: number; active: boolean }>({
    x: 180,
    y: 44,
    active: false,
  });

  useEffect(() => {
    const onBetaChanged = () => setBetaCfg(loadGlassium6BetaConfig());
    window.addEventListener('glassium6-beta-config-changed', onBetaChanged);
    return () => {
      window.removeEventListener('glassium6-beta-config-changed', onBetaChanged);
    };
  }, []);

  const updateNextGenBarCfg = (patch: Partial<NextGenTaskbarLayoutConfig>) => {
    if (patch.position !== undefined) setDockEdge(patch.position);
    if (patch.hideMode !== undefined) setDockHideMode(patch.hideMode);
    if (patch.floating !== undefined) setDockFloating(patch.floating);
  };

  const updateBetaCfg = (patch: Partial<Glassium6BetaConfig>) => {
    const next: Glassium6BetaConfig = {
      ...betaCfg,
      ...patch,
      pinnedApps: Array.isArray(patch.pinnedApps)
        ? patch.pinnedApps.slice(0, 9)
        : betaCfg.pinnedApps.slice(0, 9),
    };
    setBetaCfg(next);
    saveGlassium6BetaConfig(next);
  };

  // Glasispect UI 2: Glass optical settings
  const [glass2Cfg, setGlass2Cfg] = useState<Glasispect2GlassSettings>(() =>
    loadGlasispect2GlassSettings()
  );

  useEffect(() => {
    const onGlass2Changed = () => setGlass2Cfg(loadGlasispect2GlassSettings());
    window.addEventListener(GLASS2_CFG_EVENT, onGlass2Changed);
    return () => window.removeEventListener(GLASS2_CFG_EVENT, onGlass2Changed);
  }, []);

  const updateGlass2Cfg = (patch: Partial<Glasispect2GlassSettings>) => {
    const next: Glasispect2GlassSettings = { ...glass2Cfg, ...patch };
    setGlass2Cfg(next);
    saveGlasispect2GlassSettings(next);
  };

  const handleSelectUiModel = (
    target: 'glasispect2-glass' | 'glasispect2-material' | 'glassium' | 'glasispect-genui',
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    playSound('click');
    const rect = e.currentTarget.getBoundingClientRect();
    const originX = e.clientX > 0 || e.clientY > 0 ? e.clientX : rect.left + rect.width / 2;
    const originY = e.clientX > 0 || e.clientY > 0 ? e.clientY : rect.top + rect.height / 2;

    const palette =
      target === 'glasispect2-glass'
        ? { primary: '#38bdf8', secondary: '#f7d57e', intensity: 1.35 }
        : target === 'glasispect2-material'
        ? { primary: '#e11d48', secondary: '#f7d57e', intensity: 1.3 }
        : target === 'glasispect-genui'
        ? { primary: '#0ea5e9', secondary: '#38bdf8', intensity: 1.25 }
        : { primary: '#06b6d4', secondary: '#f7d57e', intensity: 1.2 };

    const departingStyleId = shellMode !== 'windows' ? shellMode : uiStyle;

    triggerLiquidGlassWave({
      originX,
      originY,
      oldStyleId: departingStyleId,
      oldMaterialId: betaCfg.activeMaterial,
      newStyleId: target,
      colorHex: palette.primary,
      secondaryHex: palette.secondary,
      durationMs: 4000,
      intensity: palette.intensity,
      onSweepMidpoint: () => {
        setShellMode('windows');
        setUiStyle(target);
        if (target === 'glasispect2-glass') {
          setDesignEngine('liquid-glass');
          updateBetaCfg({
            betaEnabled: false,
            uiDesignStyle: 'glass-ui',
          });
        } else if (target === 'glasispect2-material') {
          setDesignEngine('frosted-blur');
          updateBetaCfg({
            betaEnabled: true,
            uiDesignStyle: 'glasispect-material',
            activeMaterial: betaCfg.activeMaterial || 'ruby',
          });
        } else {
          setDesignEngine('liquid-glass');
          updateBetaCfg({
            betaEnabled: false,
            uiDesignStyle: 'glass-ui',
          });
        }
      },
    });
  };

  const toggleBetaPinnedApp = (appId: AppId) => {
    const exists = betaCfg.pinnedApps.includes(appId);
    if (exists) {
      if (betaCfg.pinnedApps.length <= 1) {
        addNotification({
          title: 'Glasispect UI 2: Material',
          message: isJa
            ? '最低1つのアプリはピン留めしておく必要があります。'
            : 'At least one app must remain pinned.',
        });
        return;
      }
      updateBetaCfg({ pinnedApps: betaCfg.pinnedApps.filter((id) => id !== appId) });
    } else {
      if (betaCfg.pinnedApps.length >= 9) {
        addNotification({
          title: 'Glasispect UI 2: Material',
          message: isJa
            ? 'ピン留めできるアプリは最大9個までです。別のアプリのピン留めを解除してから選択してください。'
            : 'You can pin up to 9 apps. Unpin another app first.',
        });
        return;
      }
      updateBetaCfg({ pinnedApps: [...betaCfg.pinnedApps, appId] });
    }
  };

  // AI Assistant & Backend state
  const [aiResponseStyle, setAiResponseStyle] = useState<'balanced' | 'concise' | 'detailed'>('balanced');
  const [aiAutoExecute, setAiAutoExecute] = useState(true);
  const [aiTestStatus, setAiTestStatus] = useState<'idle' | 'testing' | 'success' | 'error'>('idle');
  const [aiTestMessage, setAiTestMessage] = useState('');
  const [activeBackendUrl, setActiveBackendUrl] = useState<string>(() => getBackendBaseUrl());
  const [customBackendEnabled, setCustomBackendEnabled] = useState<boolean>(() =>
    isCustomBackendUrlEnabled()
  );
  const [koyebUrlInput, setKoyebUrlInput] = useState<string>(() => getBackendBaseUrl());
  const [koyebDiagnostic, setKoyebDiagnostic] = useState<BackendDiagnosticResult | null>(
    () => getBackendConnectionState().lastDiagnostic || null
  );
  const [koyebTestStatus, setKoyebTestStatus] = useState<'idle' | 'testing' | 'success' | 'error'>(() => {
    const st = getBackendConnectionState();
    return st.status === 'connected' ? 'success' : 'idle';
  });
  const [koyebTestMessage, setKoyebTestMessage] = useState<string>(() => {
    const st = getBackendConnectionState();
    if (st.lastDiagnostic) {
      return language === 'ja'
        ? `${st.lastDiagnostic.titleJa} — ${st.lastDiagnostic.detailJa}`
        : `${st.lastDiagnostic.titleEn} — ${st.lastDiagnostic.detailEn}`;
    }
    return st.status === 'connected'
      ? language === 'ja'
        ? `接続済み (${st.url}) — 稼働エンジン: ${st.engines.join(', ')}`
        : `Connected (${st.url}) — Active engines: ${st.engines.join(', ')}`
      : language === 'ja'
      ? `接続待機中 (${st.url}) — 「保存して接続テスト」で確認できます`
      : `Standby (${st.url}) — Click "Save & Test" to verify`;
  });

  useEffect(() => {
    let mounted = true;
    const applyState = (st: BackendConnectionState) => {
      if (!mounted) return;
      if (st.lastDiagnostic) {
        setKoyebDiagnostic(st.lastDiagnostic);
      }
      if (st.status === 'connected') {
        setKoyebTestStatus('success');
        setKoyebTestMessage(
          language === 'ja'
            ? `${st.lastDiagnostic?.titleJa || `オンライン (${st.url})`} — 稼働エンジン: ${st.engines.join(', ')}`
            : `${st.lastDiagnostic?.titleEn || `Online (${st.url})`} — Active engines: ${st.engines.join(', ')}`
        );
      } else if (st.status === 'waking') {
        setKoyebTestStatus('testing');
        setKoyebTestMessage(
          language === 'ja'
            ? `スリープ起動中 (${st.url}/health)...`
            : `Waking from sleep (${st.url}/health)...`
        );
      } else {
        setKoyebTestStatus('error');
        setKoyebTestMessage(
          language === 'ja'
            ? `${st.lastDiagnostic?.titleJa || '接続待機'} — ${st.lastDiagnostic?.detailJa || st.url}`
            : `${st.lastDiagnostic?.titleEn || 'Standby'} — ${st.lastDiagnostic?.detailEn || st.url}`
        );
      }
    };

    const onBackendStatus = (e: Event) => {
      const detail = (e as CustomEvent<BackendConnectionState>).detail;
      if (detail) applyState(detail);
    };

    window.addEventListener('glassium-backend-status', onBackendStatus);
    applyState(getBackendConnectionState());
    void wakeupBackendOnStartup().then(applyState);

    return () => {
      mounted = false;
      window.removeEventListener('glassium-backend-status', onBackendStatus);
    };
  }, [language]);

  // Accounts state
  const [profileName, setProfileName] = useState(user?.name || 'Administrator');
  const [profileEmail, setProfileEmail] = useState('user@glassium.os');
  const [profileRole, setProfileRole] = useState<'Administrator' | 'Developer' | 'Guest'>('Administrator');
  const [selectedAvatarIcon, setSelectedAvatarIcon] = useState(user?.avatar || 'User');
  const [customAvatarUrl, setCustomAvatarUrl] = useState<string | null>(null);
  // Never pre-fill the input with stored plaintext/hash; input accepts a new PIN to set/update
  const [securityPin, setSecurityPin] = useState('');
  const [pinVersion, setPinVersion] = useState(0);
  const [showEraseModal, setShowEraseModal] = useState(false);
  const [erasePinInput, setErasePinInput] = useState('');
  const [erasePinError, setErasePinError] = useState('');
  const [eraseIncludeCloud, setEraseIncludeCloud] = useState(false);
  const [eraseRunning, setEraseRunning] = useState(false);
  const [eraseProgressMsg, setEraseProgressMsg] = useState('');
  const [eraseErrorMsg, setEraseErrorMsg] = useState('');
  const [accountSaved, setAccountSaved] = useState(false);

  const getConfiguredPinRecord = (): string => getStoredSecurityPinRecord();
  const configuredPin = Boolean(getConfiguredPinRecord() || pinVersion < 0);

  // App search
  const [appSearch, setAppSearch] = useState('');

  const compressImageFile = (
    file: File,
    maxWidth: number,
    maxHeight: number,
    quality: number
  ): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('ファイルの読み込みに失敗しました'));
      reader.onload = () => {
        if (typeof reader.result !== 'string') {
          reject(new Error('画像データが不正です'));
          return;
        }
        const img = new Image();
        img.onerror = () => reject(new Error('画像のデコードに失敗しました'));
        img.onload = () => {
          let w = img.naturalWidth || img.width || maxWidth;
          let h = img.naturalHeight || img.height || maxHeight;
          const scale = Math.min(1, maxWidth / w, maxHeight / h);
          w = Math.max(1, Math.round(w * scale));
          h = Math.max(1, Math.round(h * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(reader.result as string);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });

  const handleCustomWallpaperUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressedDataUrl = await compressImageFile(file, 1440, 900, 0.78);
      addCustomWallpaper(file.name.replace(/\.[^.]+$/, ''), compressedDataUrl);
      playSound('notify');
      addNotification({
        title: isJa ? 'ディスプレイ' : 'Display',
        message: isJa ? 'カスタム壁紙を最適化して適用しました' : 'Custom wallpaper optimized and applied',
      });
    } catch {
      addNotification({
        title: isJa ? 'ディスプレイ' : 'Display',
        message: isJa ? '壁紙画像の読み込みまたは保存に失敗しました' : 'Failed to load or save wallpaper image',
      });
    }
  };

  const handleLockWallpaperUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressedDataUrl = await compressImageFile(file, 1440, 900, 0.78);
      updateLockWallpaper({
        mode: 'custom',
        customImageUrl: compressedDataUrl,
        customImageName: file.name.replace(/\.[^.]+$/, ''),
      });
      playSound('notify');
      addNotification({
        title: isJa ? 'ロック画面' : 'Lock Screen',
        message: isJa ? 'ロック画面のカスタム壁紙を更新しました' : 'Lock screen custom wallpaper updated',
      });
    } catch {
      addNotification({
        title: isJa ? 'ロック画面' : 'Lock Screen',
        message: isJa ? 'ロック画面用の壁紙画像の読み込みに失敗しました' : 'Failed to load lock screen wallpaper',
      });
    }
  };

  const handleCustomAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressedDataUrl = await compressImageFile(file, 256, 256, 0.82);
      setCustomAvatarUrl(compressedDataUrl);
      playSound('notify');
    } catch {
      addNotification({
        title: isJa ? 'アカウント' : 'Account',
        message: isJa ? 'アバター画像の読み込みに失敗しました' : 'Failed to load avatar image',
      });
    }
  };

  const handleTestAIConnection = async () => {
    setAiTestStatus('testing');
    setAiTestMessage(isJa ? 'GlassiumOS 6 AI エンジンへ接続確認中...' : 'Checking GlassiumOS 6 AI engine...');
    playSound('click');

    try {
      const data = await requestAIChat({
        message: isJa ? 'こんにちは' : 'Hello',
      });
      if (data.reply) {
        setAiTestStatus('success');
        setAiTestMessage(
          isJa
            ? `AI エンジン正常稼働中 (${data.model || 'GlassiumOS 6 AI Engine'})`
            : `AI engine online (${data.model || 'GlassiumOS 6 AI Engine'})`
        );
        addNotification({
          title: isJa ? 'AI アシスタント' : 'AI Assistant',
          message: isJa ? 'GlassiumOS 6 AI エンジンは正常に稼働しています。' : 'GlassiumOS 6 AI engine is online.',
        });
      } else {
        throw new Error(isJa ? '応答が空でした' : 'Empty response');
      }
    } catch (err: unknown) {
      setAiTestStatus('error');
      setAiTestMessage(
        isJa
          ? `確認エラー: ${err instanceof Error ? err.message : '再試行してください'}`
          : `Check error: ${err instanceof Error ? err.message : 'Please retry'}`
      );
    }
  };

  useEffect(() => {
    const onBackendUrlChanged = () => {
      const nextUrl = getBackendBaseUrl();
      setActiveBackendUrl(nextUrl);
      setCustomBackendEnabled(isCustomBackendUrlEnabled());
    };
    window.addEventListener('glassium-backend-url-changed', onBackendUrlChanged);
    return () => {
      window.removeEventListener('glassium-backend-url-changed', onBackendUrlChanged);
    };
  }, []);

  const syncSwWithActiveBackend = () => {
    try {
      configureServiceWorkerWisp(getDefaultWispUrl(), 'scramjet', 'auto', getDefaultBareUrl());
    } catch {
      // ignore SW sync errors on unsupported environments
    }
  };

  const handleToggleCustomBackend = (nextEnabled: boolean) => {
    if (!nextEnabled) {
      setCustomBackendUrlEnabled(false);
      setCustomBackendEnabled(false);
      setActiveBackendUrl(DEFAULT_BACKEND_URL);
      setKoyebUrlInput(DEFAULT_BACKEND_URL);
      setKoyebTestStatus('idle');
      setKoyebDiagnostic(null);
      setKoyebTestMessage(
        isJa
          ? `標準サーバー (${DEFAULT_BACKEND_URL}) を使用します`
          : `Using default server (${DEFAULT_BACKEND_URL})`
      );
      syncSwWithActiveBackend();
      playSound('click');
    } else {
      setCustomBackendEnabled(true);
      playSound('click');
    }
  };

  const handleSaveAndTestKoyebUrl = async () => {
    const rawCandidate = koyebUrlInput.trim();
    if (!rawCandidate) {
      setKoyebTestStatus('error');
      setKoyebDiagnostic(null);
      setKoyebTestMessage(
        isJa
          ? '接続先URLを入力してください。'
          : 'Please enter a backend server URL.'
      );
      playSound('notify');
      return;
    }

    if (isObsoleteBackendUrl(rawCandidate)) {
      setBackendBaseUrl(DEFAULT_BACKEND_URL, { enableCustom: false });
      setActiveBackendUrl(DEFAULT_BACKEND_URL);
      setCustomBackendEnabled(false);
      setKoyebUrlInput(DEFAULT_BACKEND_URL);
      setKoyebTestStatus('error');
      setKoyebDiagnostic(null);
      setKoyebTestMessage(
        isJa
          ? `廃止された旧バックエンド (${rawCandidate}) は使用できません。標準サーバー (${DEFAULT_BACKEND_URL}) に戻しました。`
          : `Obsolete backend host (${rawCandidate}) is no longer supported. Reverted to default server (${DEFAULT_BACKEND_URL}).`
      );
      syncSwWithActiveBackend();
      playSound('notify');
      return;
    }

    if (!isValidBackendUrl(rawCandidate)) {
      setKoyebTestStatus('error');
      setKoyebDiagnostic(null);
      setKoyebTestMessage(
        isJa
          ? '無効なURL形式のため保存されませんでした（https:// またはローカルURLを入力してください）。現在の接続先を維持します。'
          : 'Invalid URL format — not saved (enter an https:// or local URL). Existing connection kept.'
      );
      playSound('notify');
      return;
    }

    const candidate = normalizeBackendBaseUrl(rawCandidate);
    setKoyebTestStatus('testing');
    setKoyebDiagnostic(null);
    setKoyebTestMessage(
      isJa
        ? `サーバー (${candidate}/health) へ接続テスト中...（テスト成功時のみ保存します）`
        : `Testing backend (${candidate}/health)... (will save only if reachable)`
    );
    playSound('click');

    // Security & reliability: test reachability BEFORE saving so unreachable URLs never lock out the OS
    const diag = await diagnoseBackendUrl(candidate);
    setKoyebDiagnostic(diag);
    if (diag.ok) {
      const isCustomTarget = candidate !== DEFAULT_BACKEND_URL;
      setBackendBaseUrl(candidate, { enableCustom: isCustomTarget });
      setActiveBackendUrl(getBackendBaseUrl());
      setCustomBackendEnabled(isCustomBackendUrlEnabled());
      setKoyebUrlInput(candidate);
      setKoyebTestStatus('success');
      setKoyebTestMessage(isJa ? `${diag.titleJa} — ${diag.detailJa}` : `${diag.titleEn} — ${diag.detailEn}`);
      syncSwWithActiveBackend();
      addNotification({
        title: isJa ? 'バックエンドサーバー接続完了' : 'Backend Server Connected',
        message: isJa ? `${diag.titleJa}（接続先を保存しました）` : `${diag.titleEn} (URL saved)`,
      });
    } else {
      setKoyebTestStatus('error');
      setKoyebTestMessage(
        isJa
          ? `接続テスト失敗のため保存されませんでした（既存の接続先を維持します）: ${diag.titleJa} — ${diag.detailJa}`
          : `Connection test failed — URL was not saved (existing URL kept): ${diag.titleEn} — ${diag.detailEn}`
      );
      playSound('notify');
    }
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setUser({
      name: profileName.trim() || 'Administrator',
      email: user?.email,
      avatar: customAvatarUrl || selectedAvatarIcon,
      createdAt: user?.createdAt || Date.now(),
    });
    playSound('notify');
    setAccountSaved(true);
    addNotification({
      title: isJa ? 'アカウント' : 'Accounts',
      message: isJa ? 'アカウントプロファイルを更新しました。' : 'Account profile updated.',
    });
    setTimeout(() => setAccountSaved(false), 3000);
  };

  const handleSaveSecurityPin = async (nextPinRaw?: string) => {
    const cleanPin = (nextPinRaw !== undefined ? nextPinRaw : securityPin).trim();
    if (cleanPin && (cleanPin.length < 4 || !/^\d{4,8}$/.test(cleanPin))) {
      addNotification({
        title: isJa ? 'セキュリティ' : 'Security',
        message: isJa ? 'PINは4〜8桁の数字で入力してください。' : 'PIN must be 4–8 digits.',
      });
      return;
    }

    const hashedPin = cleanPin ? await hashSecurityPin(cleanPin) : '';
    saveHashedSecurityPinToStorage(hashedPin || null);
    setSecurityPin('');
    setPinVersion((v) => v + 1);
    playSound('notify');
    addNotification({
      title: isJa ? 'セキュリティ' : 'Security',
      message: hashedPin
        ? isJa
          ? 'セキュリティPINをこの端末にハッシュ化して保存しました（クラウド同期は行いません）。'
          : 'Security PIN hashed and saved locally on this device (never synced to cloud).'
        : isJa
        ? 'セキュリティPINコードを解除しました。'
        : 'Security PIN removed.',
    });
  };

  const runStealthLaunch = (mode: StealthLaunchMode) => {
    const res =
      mode === 'blob' ? launchStealthBlob(stealthCfg) : launchStealthAboutBlank(stealthCfg);
    setStealthStatusMsg(isJa ? res.messageJa : res.messageEn);
  };

  const requestStealthLaunch = (mode: StealthLaunchMode) => {
    if (!isStealthNoticeAcknowledged()) {
      setPendingStealthMode(mode);
      setStealthNoticeOpen(true);
      return;
    }
    runStealthLaunch(mode);
  };

  const openEraseDataModal = () => {
    playSound('click');
    setErasePinInput('');
    setErasePinError('');
    setEraseIncludeCloud(false);
    setEraseRunning(false);
    setEraseProgressMsg('');
    setEraseErrorMsg('');
    setShowEraseModal(true);
  };

  const executeEraseAllData = async () => {
    if (eraseRunning) return;
    const activePinRecord = getConfiguredPinRecord();
    if (activePinRecord) {
      const result = await verifySecurityPin(erasePinInput.trim(), activePinRecord);
      if (!result.matched) {
        setErasePinError(isJa ? 'PINコードが一致しません。' : 'Incorrect PIN.');
        playSound('notify');
        return;
      }
    }
    playSound('notify');
    setEraseRunning(true);
    setEraseErrorMsg('');
    const result = await executeCompleteDataWipe({
      includeCloud: eraseIncludeCloud && Boolean(auth.currentUser),
      onProgress: (info) => {
        setEraseProgressMsg(isJa ? info.labelJa : info.labelEn);
      },
    });
    if (!result.ok) {
      setEraseRunning(false);
      setEraseProgressMsg('');
      setEraseErrorMsg(
        result.cloudError
          ? isJa
            ? `クラウドデータの消去に失敗したため中断しました: ${result.cloudError}`
            : `Stopped because cloud deletion failed: ${result.cloudError}`
          : isJa
          ? '一部のローカルデータ消去に失敗しました。ブラウザ設定から再試行してください。'
          : 'Failed to clear some local data. Please retry or clear site storage in your browser.'
      );
      return;
    }
    setShowEraseModal(false);
    setTimeout(() => {
      window.location.reload();
    }, 140);
  };

  const handleSelectShellMode = (
    smId: ShellMode,
    e?: React.MouseEvent<HTMLButtonElement>,
    targetUiStyle?: 'glassium' | 'glasispect-genui' | 'glasispect2-glass' | 'glasispect2-material'
  ) => {
    if (smId === 'windows' && targetUiStyle && e) {
      handleSelectUiModel(targetUiStyle, e);
      return;
    }
    playSound('click');
    const rect = e?.currentTarget?.getBoundingClientRect();
    const originX =
      e && (e.clientX > 0 || e.clientY > 0)
        ? e.clientX
        : rect
        ? rect.left + rect.width / 2
        : window.innerWidth * 0.5;
    const originY =
      e && (e.clientX > 0 || e.clientY > 0)
        ? e.clientY
        : rect
        ? rect.top + rect.height / 2
        : window.innerHeight * 0.5;

    const departingStyleId = shellMode !== 'windows' ? shellMode : uiStyle;
    const shellAccentMap: Record<string, string> = {
      mac: '#f43f5e',
      windows11: '#3b82f6',
      windows10: '#0284c7',
      windows8: '#14b8a6',
      ubuntu: '#f97316',
      chromeos: '#10b981',
      dex: '#6366f1',
      windows: '#06b6d4',
    };

    triggerLiquidGlassWave({
      originX,
      originY,
      oldStyleId: departingStyleId,
      newStyleId: targetUiStyle || smId,
      colorHex: shellAccentMap[smId] || '#f7d57e',
      secondaryHex: '#f7d57e',
      durationMs: 4000,
      intensity: 1.3,
      onSweepMidpoint: () => {
        setShellMode(smId);
        if (smId === 'mac') {
          setUiStyle('macos');
          updateBetaCfg({ betaEnabled: false, uiDesignStyle: 'glass-ui' });
        } else if (smId === 'dex') {
          setUiStyle('one-ui');
          updateBetaCfg({ betaEnabled: false, uiDesignStyle: 'glass-ui' });
        } else if (smId === 'chromeos') {
          setUiStyle('material3');
          updateBetaCfg({ betaEnabled: false, uiDesignStyle: 'glass-ui' });
        } else if (smId === 'windows') {
          const nextModel = targetUiStyle || 'glassium';
          setUiStyle(nextModel);
          updateBetaCfg({
            betaEnabled: nextModel === 'glasispect2-material',
            uiDesignStyle: nextModel === 'glasispect2-material' ? 'glasispect-material' : 'glass-ui',
          });
        } else {
          setUiStyle('glassium');
          updateBetaCfg({ betaEnabled: false, uiDesignStyle: 'glass-ui' });
        }
      },
    });
  };

  const handleSelectSurfaceEngine = (deId: DesignEngine) => {
    playSound('click');
    setDesignEngine(deId);

    if (deId === 'liquid-glass') {
      setBlurAmount(24);
      setCornerRadius(18);
      setTransparency(78);
      setGlassWobble(75);
    } else if (deId === 'windows-mica') {
      setBlurAmount(14);
      setCornerRadius(12);
      setTransparency(90);
      setGlassWobble(20);
    } else if (deId === 'frosted-blur') {
      setBlurAmount(38);
      setCornerRadius(16);
      setTransparency(65);
      setGlassWobble(85);
    } else if (deId === 'dark-slate') {
      setBlurAmount(8);
      setCornerRadius(8);
      setTransparency(95);
      setGlassWobble(0);
    } else if (deId === 'cyberpunk-neon') {
      setBlurAmount(16);
      setCornerRadius(6);
      setTransparency(85);
      setGlassWobble(50);
    } else if (deId === 'miuix-glass') {
      setBlurAmount(28);
      setCornerRadius(24);
      setTransparency(72);
      setGlassWobble(60);
    }
  };

  const isJa = language === 'ja';

  const getSystemCardValueLabel = (cardId: SystemSubView): string => {
    switch (cardId) {
      case 'update':
        return otaStatus?.updateAvailable
          ? isJa
            ? '更新あり'
            : 'Update Ready'
          : `v${CURRENT_OS_VERSION}`;
      case 'display':
        return wallpaper === 'golden-sparkle' || auroraColor === 'golden-sparkle'
          ? isJa
            ? 'ゴールデンスパークル'
            : 'Golden Sparkle'
          : getWallpaperLabel(wallpaper, isJa);
      case 'sound':
        return `${volume}%`;
      case 'power':
        return lockScreenStyle === 'hyperos3' ? 'Glassium Depth' : lockScreenStyle;
      case 'multitasking':
        return taskbarAlign === 'center'
          ? isJa
            ? '中央揃え'
            : 'Centered'
          : isJa
          ? '左揃え'
          : 'Left';
      case 'language':
        return isJa ? '日本語' : 'English';
      case 'aicomponents':
        return aiAutoExecute ? (isJa ? '有効' : 'Active') : isJa ? '手動' : 'Manual';
      default:
        return '';
    }
  };

  const renderBreadcrumbHeader = (titleJa: string, titleEn: string, onBack: () => void) => (
    <div className={`flex items-center gap-3.5 mb-6 pb-3.5 border-b ${isLight ? 'border-slate-300/80' : 'border-white/[0.1]'}`}>
      <button
        type="button"
        onClick={() => {
          playSound('click');
          onBack();
        }}
        className={`w-8 h-8 rounded-xl flex items-center justify-center border transition shrink-0 cursor-pointer ${
          isLight
            ? 'bg-white border-slate-200 hover:bg-slate-100 text-slate-800 shadow-xs'
            : 'bg-white/[0.06] border-white/[0.12] hover:bg-white/[0.14] text-white/95'
        }`}
        title={isJa ? '戻る' : 'Back'}
      >
        <Icon name="ArrowLeft" size={15} />
      </button>
      <h2 className="text-base font-bold tracking-tight min-w-0 truncate">{isJa ? titleJa : titleEn}</h2>
    </div>
  );

  const isDynamicSurfaceMode =
    themeMode === 'dynamic' || themeMode === 'dynamic-dark' || themeMode === 'dynamic-light';
  const rowHoverClass = isLight ? 'hover:bg-slate-200/50' : 'hover:bg-white/[0.04]';
  const dividerClass = isLight ? 'divide-slate-200/80 border-slate-200/80' : 'divide-white/[0.07] border-white/[0.08]';
  const cardSurfaceClass = isLight
    ? 'bg-[var(--os-surface-elevated)] border border-slate-300/75 shadow-xs rounded-2xl overflow-hidden'
    : 'bg-[var(--os-surface-elevated)] border border-white/[0.12] rounded-2xl overflow-hidden';

  // Global Icon Style Selector (2.5D Frosted Glass default across all modes, with instant revert to Classic)
  const renderGlobalIconStyleCard = () => {
    const activeMat = GLASISPECT_MATERIALS[betaCfg.activeMaterial] || GLASISPECT_MATERIALS.ruby;
    return (
      <div className={`${cardSurfaceClass} p-5 space-y-3.5`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[14px] font-bold tracking-tight">
              {isJa ? 'アイコンスタイル（全UIモード共通）' : 'Icon Style (All UI Modes)'}
            </h3>
            <p className="text-[11px] opacity-60 mt-0.5">
              {isJa
                ? '多彩なシルエットと鮮やかな多層グラデーションの 2.5D フロストガラスアイコンを全モード標準搭載。旧アイコンにもワンクリックで戻せます。'
                : 'Varied silhouettes with rich multi-stop gradient 2.5D frosted glass across all modes, with 1-click revert to classic icons anytime.'}
            </p>
          </div>
          {betaCfg.iconStyle !== 'classic' && (
            <button
              type="button"
              onClick={() => {
                playSound('click');
                updateBetaCfg({ iconStyle: 'classic' });
              }}
              className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[11px] font-semibold transition cursor-pointer whitespace-nowrap"
            >
              {isJa ? '旧アイコンに戻す' : 'Revert to Classic Icons'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {(
            [
              {
                id: 'frosted-25d' as Glassium6IconStyle,
                titleJa: '2.5D すりガラス（標準）',
                titleEn: '2.5D Frosted Glass',
                subJa: '多彩な造形・多色グラデーション透過の 2.5D フロストガラス',
                subEn: 'Distinct silhouettes & multi-hue gradient frosted glass',
              },
              {
                id: 'classic' as Glassium6IconStyle,
                titleJa: '旧アイコン（クラシック）',
                titleEn: 'Classic Icons',
                subJa: '従来のオリジナル Glassium アイコン形状',
                subEn: 'Original classic Glassium icon geometry',
              },
              {
                id: 'crystal' as Glassium6IconStyle,
                titleJa: 'クリスタルカット',
                titleEn: 'Crystal Facet',
                subJa: '多面体プリズムカット＆宝石屈折ハイライト',
                subEn: 'Faceted prism cut with gemstone highlights',
              },
              {
                id: 'material' as Glassium6IconStyle,
                titleJa: 'マテリアル質感',
                titleEn: 'Material Plate',
                subJa: `選択素材「${activeMat.nameJa}」の質感・光沢`,
                subEn: `Tactile finish & sheen of ${activeMat.nameEn}`,
              },
            ] as const
          ).map((st) => {
            const active = betaCfg.iconStyle === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  playSound('click');
                  updateBetaCfg({ iconStyle: st.id });
                  if (uiStyle === 'glasispect2-material') {
                    materialAcousticSynth.playClick(betaCfg.activeMaterial);
                  }
                }}
                className={`p-3 rounded-2xl border text-left transition cursor-pointer flex flex-col justify-between gap-2.5 ${
                  active
                    ? 'bg-[var(--os-accent)]/15 border-[var(--os-accent)] ring-1 ring-[var(--os-accent)]'
                    : isLight
                    ? 'bg-slate-200/60 hover:bg-slate-200 border-slate-300'
                    : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/10'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-bold leading-snug">{isJa ? st.titleJa : st.titleEn}</span>
                  {active && <Icon name="CheckCircle2" size={14} className="text-[var(--os-accent)] shrink-0" />}
                </div>
                <div className="flex items-center gap-2 py-1">
                  <Icon name="browser" size={28} forceIconStyle={st.id} forceMaterialId={betaCfg.activeMaterial} />
                  <Icon name="synth" size={28} forceIconStyle={st.id} forceMaterialId={betaCfg.activeMaterial} />
                  <Icon name="settings" size={28} forceIconStyle={st.id} forceMaterialId={betaCfg.activeMaterial} />
                  <Icon name="game" size={28} forceIconStyle={st.id} forceMaterialId={betaCfg.activeMaterial} />
                </div>
                <div className="text-[10px] opacity-65 leading-snug">{isJa ? st.subJa : st.subEn}</div>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  // Next-Gen 4-Edge & Auto-Hide / Smart Hide Taskbar Controls (shared between Material 2 Studio & Taskbar Settings)
  const renderNextGenBarControls = () => {
    const isBottomLockedMode = isMobileUI || shellMode === 'android' || shellMode === 'ios';
    const subCardCls = isLight
      ? 'p-3.5 rounded-2xl bg-slate-200/65 border border-slate-300/80 space-y-2.5'
      : 'p-3.5 rounded-2xl bg-black/20 border border-white/10 space-y-2.5';
    const idleBtnCls = isLight
      ? 'bg-white/80 hover:bg-white text-slate-800 border border-slate-300/70'
      : 'bg-white/10 hover:bg-white/15 border border-transparent';

    return (
      <div className="space-y-2.5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className={subCardCls}>
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-bold opacity-85">
                {isJa ? 'バー配置位置（上下左右 4辺）' : '4-Edge Placement'}
              </div>
              <span className="text-[10px] font-semibold opacity-60 uppercase">
                {shellMode}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'bottom', ja: '下 (Bottom)', en: 'Bottom' },
                  { id: 'top', ja: '上 (Top)', en: 'Top' },
                  { id: 'left', ja: '左 (Left)', en: 'Left' },
                  { id: 'right', ja: '右 (Right)', en: 'Right' },
                ] as const
              ).map((edge) => {
                const active = nextGenBarCfg.position === edge.id;
                const disabled = isBottomLockedMode && edge.id !== 'bottom';
                return (
                  <button
                    key={edge.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      if (disabled) return;
                      playSound('click');
                      updateNextGenBarCfg({ position: edge.id });
                    }}
                    className={`min-h-[40px] py-2 px-2.5 rounded-xl text-[11px] font-bold transition whitespace-nowrap ${
                      active
                        ? 'bg-[var(--os-accent)] text-black shadow-sm cursor-pointer'
                        : disabled
                        ? 'opacity-35 cursor-not-allowed bg-white/5 border border-transparent'
                        : `${idleBtnCls} cursor-pointer`
                    }`}
                  >
                    {isJa ? edge.ja : edge.en}
                  </button>
                );
              })}
            </div>
            <div className="text-[10px] opacity-60 leading-snug">
              {isBottomLockedMode
                ? isJa
                  ? 'モバイル／Android／iOS シェルでは下部ドック固定です。'
                  : 'Mobile / Android / iOS shells keep the dock anchored to the bottom.'
                : isJa
                ? 'シェルモードごとに配置を記憶し、ウィンドウ領域・Start Menu・通知センターが連動します。'
                : 'Saved per shell mode; work area, Start Menu, and Notification Center follow automatically.'}
            </div>
          </div>

          <div className={subCardCls}>
            <div className="text-[11px] font-bold opacity-85">
              {isJa ? '自動非表示 / Smart Hide' : 'Auto-Hide & Smart Hide'}
            </div>
            <div className="text-[10px] opacity-65 leading-snug">
              {isJa
                ? '最大化時は常に全画面表示のためバーが自動退避します（画面端へ移動・タップまたは Alt+Shift+B で再表示）。'
                : 'Maximized windows always fill the full screen and auto-hide the bar (hover/tap edge or press Alt+Shift+B to reveal).'}
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {(
                [
                  {
                    id: 'always',
                    ja: '常に表示（最大化時は自動退避）',
                    en: 'Always Visible (Auto-hide on Maximize)',
                  },
                  {
                    id: 'auto-hide',
                    ja: '常に自動非表示（画面端で表示）',
                    en: 'Auto-Hide (Edge Reveal)',
                  },
                  {
                    id: 'smart-hide',
                    ja: 'Smart Hide（重なり・最大化時に非表示）',
                    en: 'Smart Hide (On Overlap & Maximize)',
                  },
                ] as const
              ).map((opt) => {
                const active = nextGenBarCfg.hideMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      playSound('click');
                      updateNextGenBarCfg({ hideMode: opt.id });
                    }}
                    className={`min-h-[40px] py-2 px-2.5 rounded-xl text-[11px] font-bold text-left transition cursor-pointer ${
                      active
                        ? 'bg-[var(--os-accent)] text-black shadow-sm'
                        : idleBtnCls
                    }`}
                  >
                    {isJa ? opt.ja : opt.en}
                  </button>
                );
              })}
            </div>
          </div>

          <div className={subCardCls}>
            <div className="text-[11px] font-bold opacity-85">
              {isJa ? 'バー形状' : 'Bar Geometry'}
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  playSound('click');
                  updateNextGenBarCfg({ floating: true });
                }}
                className={`min-h-[42px] py-2 px-2.5 rounded-xl text-[11px] font-bold text-left transition cursor-pointer ${
                  nextGenBarCfg.floating
                    ? 'bg-[var(--os-accent)] text-black shadow-sm'
                    : idleBtnCls
                }`}
              >
                {isJa ? 'フローティングカプセル（推奨）' : 'Floating Capsule (Recommended)'}
              </button>
              <button
                type="button"
                onClick={() => {
                  playSound('click');
                  updateNextGenBarCfg({ floating: false });
                }}
                className={`min-h-[42px] py-2 px-2.5 rounded-xl text-[11px] font-bold text-left transition cursor-pointer ${
                  !nextGenBarCfg.floating
                    ? 'bg-[var(--os-accent)] text-black shadow-sm'
                    : idleBtnCls
                }`}
              >
                {isJa ? 'エッジ密着フルワイドバー' : 'Edge-to-Edge Full Bar'}
              </button>
            </div>
            <div className="text-[10px] opacity-60 leading-snug">
              {isJa
                ? 'タッチ端末ではタスクバーの空白部分を長押ししても 4 辺へ移動できます。'
                : 'On touch screens, long-press empty taskbar space to drag it to any edge.'}
            </div>
          </div>
        </div>
      </div>
    );
  };

  // Unified Glasispect UI 2: Material Customization Studio (all former GlassiumOS 6 future features consolidated here)
  const renderGlassium6BetaStudio = () => {
    const activeMat =
      GLASISPECT_MATERIALS[betaCfg.activeMaterial] || GLASISPECT_MATERIALS.ruby;
    const gemstoneMaterials = GLASISPECT_MATERIAL_LIST.filter((m) => m.category === 'gemstone');
    const physicalMaterials = GLASISPECT_MATERIAL_LIST.filter((m) => m.category === 'natural');
    const isCloudFog = betaCfg.taskbarVariant === 'cloud-fog';
    const isPreviewGem = isGemstoneMaterial(activeMat.id);
    const previewSurfaceStyle = buildGlasispectSurfaceStyle(
      activeMat,
      matPreviewPos.x,
      matPreviewPos.y,
      betaCfg.diffuseLightIntensity,
      isLight
    );

    const selectMaterial = (matId: GlasispectMaterialId) => {
      updateBetaCfg({
        betaEnabled: true,
        uiDesignStyle: 'glasispect-material',
        dockSurfaceStyle: 'glasispect-material',
        activeMaterial: matId,
      });
      if (uiStyle !== 'glasispect2-material') {
        setUiStyle('glasispect2-material');
      }
      materialAcousticSynth.playClick(matId);
    };

    return (
      <div className={`${cardSurfaceClass} p-5 space-y-5 border border-rose-400/35`}>
        {/* Unified Material 2 Studio Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-white/10">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-md bg-gradient-to-r from-rose-500/30 to-sky-500/25 border border-rose-400/45 text-rose-100 text-[10px] font-mono font-bold">
                Glasispect UI 2: Material — Official Studio
              </span>
              <span className="text-[11px] opacity-70 font-mono">
                {isJa ? `適用中: ${activeMat.nameJa} (n=${activeMat.refractionIndex.toFixed(2)})` : `Active: ${activeMat.nameEn} (n=${activeMat.refractionIndex.toFixed(2)})`}
              </span>
            </div>
            <h3 className="text-sm font-bold tracking-tight">
              {isJa
                ? '二大宝石光学（ルビー＆ダイヤモンド）・本革・金属・石材＆公式ドック統合スタジオ'
                : 'Dual Flagship Gemstones (Ruby & Diamond), Leather, Metal, Stone & Official Dock Studio'}
            </h3>
            <p className="text-[11px] opacity-65 leading-relaxed">
              {isJa
                ? 'クリムゾンルビー＆プリズマティックダイヤモンドの多面体ファセット屈折・分光ファイアをはじめ、本革・ヘアライン鉄・彫刻玄武岩など全13種のPBR質感をドック・サイドバー・フローティングパネル中心に適用します（ウィンドウ本文は見やすく保持）。'
                : 'Applies multi-facet Ruby & Diamond TIR optics, pebble-grain leather, brushed metal, carved basalt stone and 13 PBR finishes primarily to the Dock, sidebars, and floating panels while keeping window interiors crisp and readable.'}
            </p>
          </div>
        </div>

        {/* Live Cursor-Tracked PBR Optical & Acoustic Inspection Stage */}
        <div
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            setMatPreviewPos({
              x: Math.round(e.clientX - rect.left),
              y: Math.round(e.clientY - rect.top),
              active: true,
            });
          }}
          onMouseLeave={() => setMatPreviewPos((prev) => ({ ...prev, active: false }))}
          onClick={() => materialAcousticSynth.playClick(activeMat.id)}
          style={previewSurfaceStyle}
          className="relative rounded-2xl p-4 overflow-hidden cursor-pointer select-none transition-shadow duration-300"
        >
          {isPreviewGem && (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-40"
                style={{
                  filter: 'url(#gem-refraction)',
                  WebkitFilter: 'url(#gem-refraction)',
                }}
              />
              {matPreviewPos.active && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
                  style={{
                    left: matPreviewPos.x,
                    top: matPreviewPos.y,
                    width: activeMat.id === 'diamond' ? 54 : 42,
                    height: activeMat.id === 'diamond' ? 54 : 42,
                    background:
                      'linear-gradient(90deg, transparent 43%, rgba(255,255,255,0.95) 50%, transparent 57%), linear-gradient(0deg, transparent 43%, rgba(255,255,255,0.95) 50%, transparent 57%)',
                    filter:
                      activeMat.id === 'diamond'
                        ? 'drop-shadow(0 0 8px rgba(186,230,253,0.95)) drop-shadow(0 0 14px rgba(244,114,182,0.65))'
                        : `drop-shadow(0 0 8px rgba(${activeMat.secondaryRgb.join(',')},0.92))`,
                  }}
                />
              )}
            </>
          )}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[10px] uppercase tracking-[0.18em] font-mono opacity-80">
                {isJa ? 'LIVE PBR 光学プレビュー（カーソル移動で屈折・クリックで音響試聴）' : 'LIVE PBR OPTICAL STAGE (MOVE CURSOR TO REFRACT · CLICK FOR ACOUSTICS)'}
              </div>
              <div className="text-base font-bold mt-0.5 flex items-center gap-2">
                <span>{activeMat.badgeEmoji}</span>
                <span>{isJa ? activeMat.nameJa : activeMat.nameEn}</span>
                <span className="text-[11px] font-mono opacity-75">
                  IOR {activeMat.refractionIndex.toFixed(2)} · {isJa ? `粗さ ${Math.round(activeMat.roughness * 100)}%` : `Rough ${Math.round(activeMat.roughness * 100)}%`}
                </span>
              </div>
              <div className="text-[11px] opacity-85 mt-0.5">
                {isJa ? activeMat.subtitleJa : activeMat.subtitleEn}
              </div>
            </div>
            {/* Dual Flagship Quick Switcher: Crimson Ruby vs Prismatic Diamond */}
            <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
              {(['ruby', 'diamond'] as GlasispectMaterialId[]).map((flagId) => {
                const fm = GLASISPECT_MATERIALS[flagId];
                const isSelected = betaCfg.activeMaterial === flagId;
                return (
                  <button
                    key={flagId}
                    type="button"
                    onClick={() => selectMaterial(flagId)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer border ${
                      isSelected
                        ? 'bg-white text-slate-950 border-white shadow-md'
                        : 'bg-black/35 hover:bg-black/50 text-white border-white/25'
                    }`}
                  >
                    {fm.badgeEmoji} {isJa ? (flagId === 'ruby' ? 'ルビー (標準)' : 'ダイヤモンド (透明結晶)') : flagId === 'ruby' ? 'Ruby (Default)' : 'Diamond (Crystal)'}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* 1. 4-Edge Placement & Smart Hide (Directly Accessible) */}
        <div className="space-y-2.5">
          <div>
            <h4 className="text-xs font-bold">
              {isJa ? '1. タスクバー自由配置（上下左右）＆ Smart Hide' : '1. 4-Edge Placement & Smart Hide'}
            </h4>
            <p className="text-[11px] opacity-60">
              {isJa
                ? 'タスクバーを上下左右の好きな辺へ配置し、ウィンドウと重なった時だけ自動非表示（Smart Hide）にできます'
                : 'Dock the taskbar on Top, Bottom, Left, or Right and auto-hide automatically when windows overlap'}
            </p>
          </div>
          {renderNextGenBarControls()}
        </div>

        {/* 2. Glasispect UI 2: Material — 13 Materials (6 Gemstones + 7 Physical/Natural) & Acoustic Synth */}
        <div className="pt-3 border-t border-white/10 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold">
                {isJa
                  ? '2. Glasispect UI 2 マテリアル — 乱反射＆物理サウンド（全13種）'
                  : '2. Glasispect UI 2 Material — Optical Scatter & Acoustics (13 Presets)'}
              </h4>
              <p className="text-[11px] opacity-60">
                {isJa
                  ? 'マウスが光源となって素材ごとに異なる屈折率・粗さで乱反射し、クリックやドラッグ操作で素材特有の音が鳴ります'
                  : 'Cursor light reflects by each material’s refractive index and roughness while clicks and drags trigger realistic acoustics'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => materialAcousticSynth.playClick(betaCfg.activeMaterial)}
                className="px-2.5 py-1 rounded-lg bg-fuchsia-500/20 hover:bg-fuchsia-500/30 border border-fuchsia-400/40 text-fuchsia-200 text-[11px] font-bold cursor-pointer"
              >
                {isJa ? 'クリック音試聴' : 'Test Click Sound'}
              </button>
              <button
                type="button"
                onClick={() => materialAcousticSynth.playDrag(betaCfg.activeMaterial, 1.4)}
                className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-[11px] font-bold cursor-pointer"
              >
                {isJa ? 'ドラッグ摩擦音試聴' : 'Test Drag Sound'}
              </button>
            </div>
          </div>

          {/* Gemstones (6) */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-fuchsia-300">
              {isJa
                ? '宝石マテリアル（二大フラッグシップ：ルビー＆ダイヤモンド＋光学屈折・高音クリスタル共鳴）'
                : 'Gemstone Materials (Dual Flagships: Ruby & Diamond + TIR Refraction & Crystal Chimes)'}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {gemstoneMaterials.map((mat) => {
                const selected = betaCfg.activeMaterial === mat.id;
                const isFlagship = mat.id === 'ruby' || mat.id === 'diamond';
                return (
                  <button
                    key={mat.id}
                    type="button"
                    onClick={() => selectMaterial(mat.id as GlasispectMaterialId)}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer relative overflow-hidden ${
                      selected
                        ? 'border-white ring-2 ring-[var(--os-accent)] shadow-lg'
                        : 'border-white/15 opacity-85 hover:opacity-100'
                    }`}
                    style={{
                      background: `linear-gradient(135deg, rgba(${mat.rgb.join(', ')}, 0.42), rgba(${mat.secondaryRgb.join(', ')}, 0.25))`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold truncate">
                        {mat.badgeEmoji} {isJa ? mat.nameJa : mat.nameEn}
                      </span>
                      <span className="text-[9px] font-mono opacity-85 shrink-0">
                        {isFlagship ? '★ ' : ''}n={mat.refractionIndex.toFixed(2)}
                      </span>
                    </div>
                    <div className="text-[10px] opacity-80 mt-1 line-clamp-1">
                      {isJa ? mat.subtitleJa : mat.subtitleEn}
                    </div>
                    <div className="text-[9px] font-mono text-cyan-200/90 mt-0.5">
                      {isJa ? mat.soundDescriptionJa : mat.soundDescriptionEn}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Physical / Natural Materials (7: Iron, Leather, Stone, Water, Ice, Leaf, Wood) */}
          <div className="space-y-1.5 pt-1">
            <div className="text-[11px] font-bold text-emerald-300">
              {isJa
                ? '自然・物理マテリアル（ヘアライン鉄・本革・彫刻玄武岩・水・氷・葉・木）'
                : 'Natural & Physical Materials (Brushed Iron, Leather, Carved Stone, Water, Ice, Leaf, Timber)'}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {physicalMaterials.map((mat) => {
                const selected = betaCfg.activeMaterial === mat.id;
                return (
                  <button
                    key={mat.id}
                    type="button"
                    onClick={() => selectMaterial(mat.id as GlasispectMaterialId)}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer relative overflow-hidden ${
                      selected
                        ? 'border-white ring-2 ring-[var(--os-accent)] shadow-lg'
                        : 'border-white/15 opacity-85 hover:opacity-100'
                    }`}
                    style={{
                      background: `linear-gradient(135deg, rgba(${mat.rgb.join(', ')}, 0.42), rgba(${mat.secondaryRgb.join(', ')}, 0.25))`,
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold">
                        {mat.badgeEmoji} {isJa ? mat.nameJa : mat.nameEn}
                      </span>
                      <span className="text-[9px] font-mono opacity-80">
                        {isJa ? `粗さ ${Math.round(mat.roughness * 100)}%` : `Rough ${Math.round(mat.roughness * 100)}%`}
                      </span>
                    </div>
                    <div className="text-[10px] opacity-80 mt-1 line-clamp-1">
                      {isJa ? mat.subtitleJa : mat.subtitleEn}
                    </div>
                    <div className="text-[9px] font-mono text-emerald-200/90 mt-0.5">
                      {isJa ? mat.soundDescriptionJa : mat.soundDescriptionEn}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mouse Light Diffuse Intensity & Material Sound Toggle */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 items-center">
            <CustomSlider
              min={0}
              max={100}
              value={betaCfg.diffuseLightIntensity}
              onChange={(val) => updateBetaCfg({ diffuseLightIntensity: val })}
              label={isJa ? 'マウス光源の乱反射強度' : 'Cursor Light Diffuse Intensity'}
              valueText={`${betaCfg.diffuseLightIntensity}%`}
            />
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.04] border border-white/10">
              <div>
                <div className="text-xs font-bold">
                  {isJa ? 'クリック＆ドラッグ時の素材サウンド' : 'Material Click & Drag Sounds'}
                </div>
                <div className="text-[10px] opacity-60">
                  {isJa
                    ? `操作時に「${activeMat.nameJa}」の物理音を鳴らす`
                    : `Play ${activeMat.nameEn} physics audio on interaction`}
                </div>
              </div>
              <ToggleSwitch
                checked={betaCfg.materialSoundEnabled}
                onChange={(val) => updateBetaCfg({ materialSoundEnabled: val })}
              />
            </div>
          </div>
        </div>

        {/* 3. Taskbar Variant, Cloud/Fog & Pinned Apps (All Unified) */}
        <div className="pt-3 border-t border-white/10 space-y-3.5">
          <div>
            <h4 className="text-xs font-bold">
              {isJa
                ? '3. タスクバー特殊エフェクト・ピン留め＆ウィジェット表示'
                : '3. Special Taskbar Effects, Pinned Apps & Widgets'}
            </h4>
            <p className="text-[11px] opacity-60">
              {isJa
                ? '標準の次世代バーに加え、カーソル接近で雲が凝結する「クラウド / フォグ」モードやピン留めアプリ（最大9個）をカスタマイズできます'
                : 'Switch between Next-Gen Bar and Cloud/Fog condensation mode, and customize pinned apps (up to 9) and toolbar buttons'}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {(
              [
                {
                  id: 'glassium5-default' as Glassium6TaskbarVariant,
                  labelJa: '次世代 Material 2 バー',
                  labelEn: 'Next-Gen Material 2 Bar',
                  descJa: '4辺配置・Smart Hide・PBR質感対応の標準バー',
                  descEn: '4-edge, Smart Hide & PBR surface flagship bar',
                },
                {
                  id: 'cloud-fog' as Glassium6TaskbarVariant,
                  labelJa: 'クラウド / フォグ',
                  labelEn: 'Cloud / Fog',
                  descJa: 'マウスを下に移動すると雲が集まりタスクバー化',
                  descEn: 'Clouds condense into a bar when hovering near the bottom edge',
                },
                {
                  id: 'dock' as Glassium6TaskbarVariant,
                  labelJa: 'フローティングドック',
                  labelEn: 'Floating Dock',
                  descJa: '最大9アプリ・AI・ニュース・検索UIを自由に構成',
                  descEn: 'Floating dock with up to 9 pinned apps, AI, News & Search',
                },
                {
                  id: 'side-dock' as Glassium6TaskbarVariant,
                  labelJa: 'サイドドック（縦型）',
                  labelEn: 'Vertical Side Dock',
                  descJa: '左右エッジに浮かぶスリムな縦型ドック',
                  descEn: 'Sleek vertical floating dock on left or right edge',
                },
                {
                  id: 'taskbar' as Glassium6TaskbarVariant,
                  labelJa: '全幅タスクバー',
                  labelEn: 'Full-Width Taskbar',
                  descJa: '画面端まで広がるクラシック全幅バー',
                  descEn: 'Edge-to-edge full-width taskbar',
                },
                {
                  id: 'sidebar' as Glassium6TaskbarVariant,
                  labelJa: 'フルハイトサイドバー',
                  labelEn: 'Full-Height Sidebar',
                  descJa: '画面の左右端を縦いっぱいに使うサイドバー',
                  descEn: 'Full-height vertical sidebar along left or right edge',
                },
              ] as const
            ).map((tb) => {
              const active = betaCfg.taskbarVariant === tb.id;
              return (
                <button
                  key={tb.id}
                  type="button"
                  onClick={() => {
                    updateBetaCfg({
                      taskbarVariant: tb.id,
                      betaEnabled: true,
                    });
                    if (tb.id === 'side-dock' || tb.id === 'sidebar') {
                      updateNextGenBarCfg({
                        position: nextGenBarCfg.position === 'right' ? 'right' : 'left',
                        floating: tb.id === 'side-dock',
                      });
                    } else if (tb.id === 'dock') {
                      updateNextGenBarCfg({ floating: true });
                    } else if (tb.id === 'taskbar') {
                      updateNextGenBarCfg({ floating: false });
                    }
                    materialAcousticSynth.playClick(betaCfg.activeMaterial);
                  }}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                    active
                      ? 'bg-[var(--os-accent)] text-black font-bold border-transparent shadow-md'
                      : isLight
                      ? 'bg-slate-200/70 hover:bg-slate-300/70 text-slate-800 border-slate-300'
                      : 'bg-white/5 hover:bg-white/10 text-white border-white/10'
                  }`}
                >
                  <div className="text-xs font-bold">{isJa ? tb.labelJa : tb.labelEn}</div>
                  <div className={`text-[10px] mt-1 leading-snug ${active ? 'opacity-85' : 'opacity-60'}`}>
                    {isJa ? tb.descJa : tb.descEn}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Cloud / Fog Exclusive Customization */}
          {isCloudFog && (
            <div className="p-4 rounded-2xl bg-cyan-500/10 border border-cyan-400/30 space-y-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-cyan-200">
                    {isJa ? 'クラウド / フォグ 専用カスタマイズ' : 'Cloud / Fog Customization'}
                  </div>
                  <div className="text-[11px] opacity-70">
                    {isJa
                      ? '画面下部にカーソルを移動すると雲が凝結してタスクバーになります（色・濃度・集まる速度を調整できます）。'
                      : 'Clouds condense when hovering near the bottom edge. Customize tint, opacity, and gather speed.'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
                <div>
                  <label className="block text-[11px] font-bold mb-1.5">
                    {isJa ? '雲の色' : 'Cloud Tint'}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={betaCfg.cloudColor}
                      onChange={(e) => updateBetaCfg({ cloudColor: e.target.value })}
                      className="w-8 h-8 rounded cursor-pointer border border-white/30 bg-transparent"
                    />
                    <div className="flex flex-wrap gap-1">
                      {['#e0f2fe', '#c084fc', '#fbcfe8', '#a7f3d0', '#fde68a', '#93c5fd'].map(
                        (hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => updateBetaCfg({ cloudColor: hex })}
                            style={{ backgroundColor: hex }}
                            className="w-5 h-5 rounded-full border border-white/40 cursor-pointer hover:scale-110 transition"
                            title={hex}
                          />
                        )
                      )}
                    </div>
                  </div>
                </div>

                <CustomSlider
                  min={20}
                  max={95}
                  value={betaCfg.cloudOpacity}
                  onChange={(val) => updateBetaCfg({ cloudOpacity: val })}
                  label={isJa ? '雲の濃度' : 'Cloud Opacity'}
                  valueText={`${betaCfg.cloudOpacity}%`}
                />

                <CustomSlider
                  min={0.4}
                  max={2.5}
                  step={0.1}
                  value={betaCfg.cloudGatherSpeed}
                  onChange={(val) => updateBetaCfg({ cloudGatherSpeed: val })}
                  label={isJa ? '雲が集まる速度' : 'Gather Speed'}
                  valueText={`${betaCfg.cloudGatherSpeed.toFixed(1)}x`}
                />
              </div>
            </div>
          )}

          {/* Toolbar Toggles & Pinned Apps (Always accessible in Material 2 Studio) */}
          <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/15 space-y-4">

              {/* Feature Buttons Show/Hide: AI Button, News Button, Search UI */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-black/20 border border-white/10">
                  <div>
                    <div className="text-xs font-bold">{isJa ? 'AI ボタン表示' : 'Show AI Button'}</div>
                    <div className="text-[10px] opacity-60">
                      {isJa ? 'AI アシスタント起動ボタン' : 'Quick AI assistant trigger'}
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={betaCfg.showAIButton}
                    onChange={(val) => updateBetaCfg({ showAIButton: val })}
                  />
                </div>

                <div className="flex items-center justify-between p-2.5 rounded-xl bg-black/20 border border-white/10">
                  <div>
                    <div className="text-xs font-bold">{isJa ? 'ニュースボタン表示' : 'Show News Button'}</div>
                    <div className="text-[10px] opacity-60">
                      {isJa ? '最新ニュースフィードボタン' : 'Live news feed button'}
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={betaCfg.showNewsButton}
                    onChange={(val) => updateBetaCfg({ showNewsButton: val })}
                  />
                </div>

                <div className="flex items-center justify-between p-2.5 rounded-xl bg-black/20 border border-white/10">
                  <div>
                    <div className="text-xs font-bold">{isJa ? '検索 UI 表示' : 'Show Search Box'}</div>
                    <div className="text-[10px] opacity-60">
                      {isJa ? 'クイックアプリ検索ボックス' : 'Quick app search bar'}
                    </div>
                  </div>
                  <ToggleSwitch
                    checked={betaCfg.showSearchUI}
                    onChange={(val) => updateBetaCfg({ showSearchUI: val })}
                  />
                </div>
              </div>

              {/* Pinned Apps Selector (Up to 9 Apps) */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold">
                      {isJa ? 'ピン留めするアプリの選択（最大 9 個）' : 'Pinned Apps (Up to 9)'}
                    </span>
                    <span className="ml-2 text-[11px] opacity-65">
                      {isJa ? 'クリックしてピン留めを切り替え' : 'Click to toggle pinned apps'}
                    </span>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold ${
                      betaCfg.pinnedApps.length >= 9
                        ? 'bg-amber-500/25 text-amber-300 border border-amber-400/40'
                        : 'bg-cyan-500/20 text-cyan-300'
                    }`}
                  >
                    {isJa
                      ? `選択中: ${betaCfg.pinnedApps.length} / 9 個`
                      : `Selected: ${betaCfg.pinnedApps.length} / 9`}
                  </span>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {PINNABLE_APPS_CATALOG.map((item) => {
                    const isPinned = betaCfg.pinnedApps.includes(item.appId);
                    const orderIdx = betaCfg.pinnedApps.indexOf(item.appId);
                    return (
                      <button
                        key={item.appId}
                        type="button"
                        onClick={() => {
                          toggleBetaPinnedApp(item.appId);
                          materialAcousticSynth.playClick(betaCfg.activeMaterial);
                        }}
                        className={`p-2 rounded-xl border text-left transition cursor-pointer flex items-center gap-2 relative ${
                          isPinned
                            ? 'bg-[var(--os-accent)]/20 border-[var(--os-accent)] font-bold'
                            : 'bg-white/5 hover:bg-white/10 border-white/10 opacity-70 hover:opacity-100'
                        }`}
                      >
                        <Icon name={item.appId} size={18} />
                        <span className="text-[11px] truncate">{isJa ? item.labelJa : item.labelEn}</span>
                        {isPinned && (
                          <span className="ml-auto px-1.5 py-0.2 rounded bg-[var(--os-accent)] text-black text-[9px] font-mono font-bold">
                            {orderIdx + 1}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
        </div>
      </div>
    );
  };

  const isSideNav = !isMobileUI && navDockMode === 'side';
  const settingsSpring = { type: 'spring' as const, stiffness: 390, damping: 32, mass: 0.85 };
  const currentNavMeta = SIDEBAR_NAV.find((n) => n.id === activeCategory) || SIDEBAR_NAV[0];
  const isInSubView = systemSubView !== 'main' || personalSubView !== 'main' || accountsSubView !== 'main';

  useWindowMorphDock({
    subtitle: isJa ? currentNavMeta.labelJa : currentNavMeta.labelEn,
    pillQuickActions: [
      ...(isInSubView
        ? [
            {
              id: 'set-back',
              label: isJa ? '戻る' : 'Back',
              icon: 'ArrowLeft',
              onClick: () => {
                playSound('click');
                setSystemSubView('main');
                setPersonalSubView('main');
                setAccountsSubView('main');
              },
            },
          ]
        : []),
      {
        id: 'set-sidebar-toggle',
        label: isSideNav ? (isJa ? 'サイドバーを隠す' : 'Hide Sidebar') : isJa ? 'サイドバーを表示' : 'Show Sidebar',
        icon: 'PanelLeft',
        active: isSideNav,
        onClick: () => {
          playSound('click');
          setNavDockMode((m) => (m === 'side' ? 'bottom' : 'side'));
        },
      },
    ],
    items: [
      ...SIDEBAR_NAV.map((nav) => ({
        id: `set-cat-${nav.id}`,
        label: isJa ? nav.labelJa : nav.labelEn,
        icon: nav.icon,
        active: activeCategory === nav.id,
        onClick: () => {
          playSound('click');
          setActiveCategory(nav.id);
          setSystemSubView('main');
          setPersonalSubView('main');
          setAccountsSubView('main');
        },
      })),
      {
        id: 'set-sidebar-toggle',
        label: isSideNav ? (isJa ? 'サイドバーを隠す' : 'Hide Sidebar') : isJa ? '左サイドバー表示' : 'Show Sidebar',
        icon: 'PanelLeft',
        active: isSideNav,
        onClick: () => {
          playSound('click');
          setNavDockMode((m) => (m === 'side' ? 'bottom' : 'side'));
        },
      },
    ],
  });

  return (
    <LayoutGroup id="settings-hyperos-morph">
      <div
        className={`relative flex h-full w-full select-none overflow-hidden font-sans bg-transparent ${
          isLight ? 'text-slate-900' : 'text-slate-100'
        }`}
      >
        {/* Frosted Liquid Glass Left Sidebar */}
        {isSideNav && (
          <motion.div
            layout
            transition={settingsSpring}
            className="os-glass-sidebar w-60 shrink-0 m-2.5 mr-0 rounded-[24px] px-3.5 py-4 flex flex-col justify-between z-20"
          >
            <div className="space-y-4 overflow-y-auto pr-0.5 custom-scrollbar">
              {/* User Compact Profile */}
              <div
                className={`flex items-center justify-between gap-2 px-1.5 pb-3.5 border-b ${
                  isLight ? 'border-slate-900/10' : 'border-white/[0.10]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-sky-500/25 to-indigo-500/15 border border-white/20 text-[var(--os-accent)] flex items-center justify-center font-bold overflow-hidden shrink-0 shadow-inner">
                    {customAvatarUrl ? (
                      <img src={customAvatarUrl} alt="Avatar" className="w-full h-full object-cover" />
                    ) : selectedAvatarIcon &&
                      (selectedAvatarIcon.startsWith('avatar-') ||
                        selectedAvatarIcon.startsWith('http://') ||
                        selectedAvatarIcon.startsWith('https://') ||
                        selectedAvatarIcon.startsWith('data:image/') ||
                        selectedAvatarIcon.startsWith('/')) ? (
                      <AvatarRenderer avatar={selectedAvatarIcon} size={40} className="rounded-2xl" />
                    ) : (
                      <Icon name={selectedAvatarIcon || 'User'} size={19} fluent={false} />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-bold tracking-tight truncate">{profileName}</div>
                    <div className="text-[11px] opacity-60 truncate">
                      {user?.email ||
                        (isJa
                          ? profileRole === 'Administrator'
                            ? '管理者'
                            : profileRole === 'Developer'
                            ? '開発者'
                            : 'ゲスト'
                          : profileRole)}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    playSound('click');
                    setNavDockMode('bottom');
                  }}
                  title={isJa ? 'サイドバーを折りたたむ' : 'Collapse Sidebar'}
                  className="w-7 h-7 rounded-xl os-glass-btn flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Icon name="PanelLeft" size={13} />
                </button>
              </div>

              {/* Navigation Items with Spring Active Highlight Pill */}
              <nav className="space-y-1">
                {SIDEBAR_NAV.map((nav) => {
                  const active = activeCategory === nav.id;
                  return (
                    <button
                      key={nav.id}
                      type="button"
                      onClick={() => {
                        playSound('click');
                        setActiveCategory(nav.id);
                        setSystemSubView('main');
                        setPersonalSubView('main');
                        setAccountsSubView('main');
                      }}
                      className={`relative w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs transition-colors cursor-pointer ${
                        active
                          ? isLight
                            ? 'text-slate-950 font-bold'
                            : 'text-white font-bold'
                          : isLight
                          ? 'text-slate-700 font-medium hover:bg-slate-900/[0.06]'
                          : 'text-slate-200/80 font-medium hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="settings-active-nav-pill"
                          transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                          className={`absolute inset-0 rounded-xl pointer-events-none ${
                            isLight
                              ? 'bg-white/85 border border-slate-900/10 shadow-sm'
                              : 'bg-white/[0.12] border border-white/[0.16] shadow-sm'
                          }`}
                        />
                      )}
                      <span
                        className={`relative z-10 w-7 h-7 rounded-lg bg-gradient-to-br ${nav.badgeGradient} border flex items-center justify-center shrink-0 ${nav.iconColor}`}
                      >
                        <Icon name={nav.icon} size={15} />
                      </span>
                      <span className="relative z-10 tracking-tight truncate">
                        {isJa ? nav.labelJa : nav.labelEn}
                      </span>
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* System Version Tag & Release Notes Button */}
            <div
              className={`px-2 pt-3 text-[11px] border-t flex items-center justify-between font-mono shrink-0 ${
                isLight ? 'border-slate-900/10' : 'border-white/[0.09]'
              }`}
            >
              <span className="opacity-70 font-bold">GlassiumOS 6</span>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('open-glassium-v6-notes'))}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
                  isLight
                    ? 'bg-sky-500/15 hover:bg-sky-500/25 text-sky-800'
                    : 'bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-200'
                }`}
              >
                6 U1 FIX 1
              </button>
            </div>
          </motion.div>
        )}

        {/* Main Content View Container */}
        <div className="flex-1 overflow-y-auto px-6 py-4 custom-scrollbar relative">
          {/* Clean Context Header Strip with opaque backdrop so scrolled text never overlaps back button */}
          <div
            className={`sticky top-0 z-20 mb-6 rounded-[16px] px-4 py-2.5 flex items-center justify-between gap-4 border shadow-md backdrop-blur-2xl ${
              isLight
                ? 'bg-white/92 border-slate-300/80 text-slate-900'
                : 'bg-slate-900/92 border-white/15 text-white'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              {isInSubView && (
                <button
                  type="button"
                  onClick={() => {
                    playSound('click');
                    setSystemSubView('main');
                    setPersonalSubView('main');
                    setAccountsSubView('main');
                  }}
                  className="w-8 h-8 rounded-xl os-glass-btn flex items-center justify-center cursor-pointer shrink-0 mr-0.5"
                  title={isJa ? 'トップへ戻る' : 'Back to Category'}
                >
                  <Icon name="ArrowLeft" size={14} />
                </button>
              )}
              <span
                className={`w-7 h-7 rounded-lg bg-gradient-to-br ${currentNavMeta.badgeGradient} border flex items-center justify-center shrink-0 ${currentNavMeta.iconColor}`}
              >
                <Icon name={currentNavMeta.icon} size={14} />
              </span>
              <span className="text-xs font-bold tracking-tight truncate">
                {isJa ? currentNavMeta.labelJa : currentNavMeta.labelEn}
              </span>
            </div>
            {!isMobileUI && (
              <button
                type="button"
                onClick={() => {
                  playSound('click');
                  setNavDockMode((m) => (m === 'side' ? 'bottom' : 'side'));
                }}
                className="px-2.5 py-1 rounded-xl os-glass-btn text-[11px] font-medium flex items-center gap-1.5 cursor-pointer shrink-0"
                title={
                  isSideNav
                    ? isJa
                      ? '左サイドバーを折りたたむ'
                      : 'Collapse Left Sidebar'
                    : isJa
                    ? '左サイドバーを表示'
                    : 'Show Left Sidebar'
                }
              >
                <Icon name="PanelLeft" size={13} />
                <span className="hidden sm:inline">
                  {isSideNav
                    ? isJa
                      ? 'サイドバーを隠す'
                      : 'Hide Sidebar'
                    : isJa
                    ? '左サイドバー'
                    : 'Left Sidebar'}
                </span>
              </button>
            )}
          </div>

          {/* Mobile Touch Category Tab Strip */}
          {isMobileUI && (
            <div className="mb-3 flex items-center gap-1.5 overflow-x-auto pb-1">
              {SIDEBAR_NAV.map((nav) => {
                const active = activeCategory === nav.id;
                return (
                  <button
                    key={nav.id}
                    type="button"
                    onClick={() => {
                      playSound('click');
                      setActiveCategory(nav.id);
                      setSystemSubView('main');
                      setPersonalSubView('main');
                      setAccountsSubView('main');
                    }}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer border ${
                      active
                        ? isLight
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-950 border-white'
                        : isLight
                        ? 'bg-white/75 text-slate-700 border-slate-300/70'
                        : 'bg-white/[0.06] text-white/80 border-white/12'
                    }`}
                  >
                    <Icon name={nav.icon} size={14} />
                    <span>{isJa ? nav.labelJa : nav.labelEn}</span>
                  </button>
                );
              })}
            </div>
          )}

          <AnimatePresence mode="wait">
          {/* ==================== 1. SYSTEM CATEGORY ==================== */}
          {activeCategory === 'system' && (
            <motion.div
              key="cat-system"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
              className="max-w-4xl space-y-5"
            >
              {systemSubView === 'main' ? (
                <>
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h1 className="text-2xl font-bold tracking-tight">
                        {isJa ? 'システム' : 'System'}
                      </h1>
                      <p className="text-xs opacity-50 mt-1">
                        {isJa
                          ? 'GlassiumOS 6 のディスプレイ、動的背景、サウンド、電源、更新履歴を管理します'
                          : 'Manage GlassiumOS 6 display, dynamic backgrounds, audio, power, and update history'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          playSound('click');
                          setSystemSubView('update');
                          void refreshOtaStatus();
                        }}
                        className="px-3.5 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-xs font-bold text-sky-200 flex items-center gap-2 transition cursor-pointer shadow-md"
                      >
                        <Icon name="Download" size={15} className="text-sky-300" />
                        <span>{isJa ? 'システムアップデート' : 'System Update'}</span>
                        {otaStatus?.updateAvailable && (
                          <span className="h-2 w-2 rounded-full bg-cyan-400 animate-pulse" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => window.dispatchEvent(new CustomEvent('open-glassium-u5-notes'))}
                        className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-cyan-500/25 to-fuchsia-500/25 hover:from-cyan-500/40 hover:to-fuchsia-500/40 border border-cyan-400/40 text-xs font-bold text-cyan-200 flex items-center gap-2 transition cursor-pointer shadow-md"
                      >
                        <Icon name="Sparkles" size={15} className="text-cyan-300" />
                        <span>{isJa ? '更新ノートを開く' : 'Open Release Notes'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Mobile UI & 4 Mobile OS Modes (Manual Preview on PC; Native on Smartphones) */}
                  <div className={`${cardSurfaceClass} p-4 space-y-3.5`}>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Icon name="Smartphone" size={16} className="text-sky-400 shrink-0" />
                          <span className="text-sm font-bold">
                            {isJa ? 'モバイル UI & プレビュー' : 'Mobile UI & Preview'}
                          </span>
                        </div>
                        <p className="text-[11px] opacity-65 mt-0.5 leading-relaxed">
                          {isRealMobileDevice
                            ? isJa
                              ? 'スマートフォン端末としてモバイル UI で動作中です。4つのモバイル OS モードを切り替えられます。'
                              : 'Running natively in Mobile UI on your smartphone. Switch between 4 Mobile OS modes below.'
                            : isJa
                            ? 'PCブラウザでは画面幅によって自動切替されません。下のトグルでのみモバイル UI を手動プレビューできます。'
                            : 'Desktop PC browsers never auto-switch to Mobile UI. Use this toggle to manually preview Mobile UI.'}
                        </p>
                      </div>

                      {!isRealMobileDevice && (
                        <button
                          type="button"
                          onClick={() => {
                            playSound('click');
                            setMobilePreviewEnabled(!mobilePreviewEnabled);
                          }}
                          className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer shrink-0 border ${
                            mobilePreviewEnabled
                              ? 'bg-sky-500 text-white border-sky-400 shadow-md'
                              : isLight
                              ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                              : 'bg-white/12 text-white border-white/20 hover:bg-white/20'
                          }`}
                        >
                          <Icon name={mobilePreviewEnabled ? 'Monitor' : 'Smartphone'} size={14} />
                          <span>
                            {mobilePreviewEnabled
                              ? isJa
                                ? 'プレビューを終了 (PCへ戻る)'
                                : 'Exit Mobile Preview'
                              : isJa
                              ? 'モバイル UI をプレビュー'
                              : 'Preview Mobile UI'}
                          </span>
                        </button>
                      )}
                    </div>

                    {/* 4 Mobile OS Modes Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {MOBILE_OS_MODES.map((mode) => {
                        const active = mobileOsMode === mode.id;
                        return (
                          <button
                            key={mode.id}
                            type="button"
                            onClick={() => {
                              playSound('click');
                              setMobileOsMode(mode.id);
                            }}
                            className={`rounded-xl border p-3 text-left transition cursor-pointer flex items-center gap-3 ${
                              active
                                ? isLight
                                  ? 'bg-sky-500/12 border-sky-500 ring-1 ring-sky-500/40'
                                  : 'bg-sky-500/18 border-sky-400/70 ring-1 ring-sky-400/30'
                                : isLight
                                ? 'bg-white/60 border-slate-300/70 hover:bg-white'
                                : 'bg-white/[0.04] border-white/12 hover:bg-white/[0.08]'
                            }`}
                          >
                            <div
                              className="h-9 w-9 shrink-0 rounded-xl border border-white/25 shadow-inner"
                              style={{ background: mode.cardGradient }}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold truncate">{mode.name}</span>
                                {active && <Icon name="Check" size={14} className="text-sky-400 shrink-0" />}
                              </div>
                              <div className="text-[10.5px] opacity-65 truncate mt-0.5">
                                {isJa ? mode.taglineJa : mode.taglineEn}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10">
                      <span className="text-[11px] opacity-60">
                        {isJa ? 'モバイル専用の初期設定 (Mobile OOBE) を確認' : 'Replay dedicated Mobile OOBE setup'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          playSound('click');
                          if (!isRealMobileDevice) {
                            setMobilePreviewEnabled(true);
                          }
                          setMobileOobeOpen(true);
                        }}
                        className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer border ${
                          isLight
                            ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                            : 'bg-white/10 border-white/15 text-white hover:bg-white/18'
                        }`}
                      >
                        {isJa ? 'モバイル OOBE を起動' : 'Launch Mobile OOBE'}
                      </button>
                    </div>
                  </div>

                  {/* Step 8-1: Storage Usage, Persistence Request & History Bounds */}
                  <StoragePersistenceCard
                    isJa={isJa}
                    isLight={isLight}
                    cardSurfaceClass={cardSurfaceClass}
                    onClickSound={() => playSound('click')}
                    onNotify={(title, message) => addNotification({ title, message })}
                  />

                  {/* Complete GlassiumOS 5 Update History Card (u5 -> u1) */}
                  <div className={`${cardSurfaceClass} p-4 space-y-3`}>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5 border-white/10">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-mono font-bold">
                          6 U1 FIX 1
                        </span>
                        <span className="text-xs font-bold">
                          {isJa ? 'これまでのアップデート履歴' : 'System Update History'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => window.dispatchEvent(new CustomEvent('open-glassium-u5-notes'))}
                        className="text-[11px] font-bold text-cyan-400 hover:underline cursor-pointer"
                      >
                        {isJa ? '詳細ダイアログを表示 →' : 'Open Details Modal →'}
                      </button>
                    </div>

                    <div className="space-y-2 text-xs">
                      {OS_UPDATE_HISTORY.map((rel) => {
                        const isOpen = expandedReleaseVersion === rel.version;
                        const changes = isJa ? rel.changesJa : rel.changesEn;
                        return (
                          <div
                            key={rel.version}
                            className={`rounded-xl border transition ${
                              isLight
                                ? 'bg-white/60 border-slate-300/70'
                                : 'bg-white/[0.03] border-white/10'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                playSound('click');
                                setExpandedReleaseVersion(isOpen ? '' : rel.version);
                              }}
                              className="w-full p-3 text-left flex items-center justify-between gap-2 cursor-pointer"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold shrink-0 ${rel.tagColor}`}
                                >
                                  {rel.version}
                                </span>
                                <span className="font-bold truncate">
                                  {isJa ? rel.titleJa : rel.titleEn}
                                </span>
                              </div>
                              <Icon
                                name={isOpen ? 'ChevronDown' : 'ChevronRight'}
                                size={15}
                                className="opacity-60 shrink-0"
                              />
                            </button>
                            {isOpen && (
                              <div className="px-3 pb-3 pt-1 border-t border-white/10 space-y-2">
                                <p className="text-[11px] opacity-75 leading-relaxed">
                                  {isJa ? rel.summaryJa : rel.summaryEn}
                                </p>
                                <ul className="space-y-1 pl-3.5 list-disc text-[11px] opacity-80 leading-relaxed">
                                  {changes.map((line, i) => (
                                    <li key={i}>{line}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Unified GlassiumOS 6 future studio now lives cleanly inside Personalization -> Glasispect UI 2: Material */}

                  <div className={`${cardSurfaceClass} divide-y ${dividerClass}`}>
                    {SYSTEM_CARDS.map((card) => (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => {
                          playSound('click');
                          setSystemSubView(card.id);
                        }}
                        className={`w-full flex items-center justify-between py-4 px-4 transition text-left group ${rowHoverClass}`}
                      >
                        <div className="flex items-center gap-4 min-w-0 pr-4">
                          <div
                            className={`w-10 h-10 rounded-xl bg-gradient-to-br ${card.badgeGradient} border flex items-center justify-center shrink-0 shadow-inner ${card.iconColor}`}
                          >
                            <Icon name={card.icon} size={19} />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[13px] font-bold tracking-tight group-hover:text-[var(--os-accent)] transition-colors">
                              {isJa ? card.titleJa : card.titleEn}
                            </div>
                            <div className="text-[11px] opacity-50 truncate mt-0.5 leading-relaxed">
                              {isJa ? card.descJa : card.descEn}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="text-[11px] font-medium opacity-45 group-hover:opacity-75 transition-opacity">
                            {getSystemCardValueLabel(card.id)}
                          </span>
                          <Icon
                            name="ChevronRight"
                            size={15}
                            className="opacity-30 group-hover:opacity-90 group-hover:translate-x-0.5 transition"
                          />
                        </div>
                      </button>
                    ))}
                  </div>

                  {/* Backend Server Connection Card (Render / Koyeb / Railway) */}
                  <div className={`${cardSurfaceClass} p-4 space-y-3`}>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/25 via-cyan-500/15 to-blue-600/10 border border-emerald-400/30 flex items-center justify-center shrink-0 shadow-inner text-emerald-300">
                          <Icon name="Server" size={19} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13px] font-bold tracking-tight">
                            {isJa ? 'バックエンドサーバー接続' : 'Backend Server Connection'}
                          </div>
                          <div className="text-[11px] opacity-50 mt-0.5 leading-relaxed">
                            {isJa
                              ? '独自ドメイン運用時にバックエンドサーバーURLを設定すると、プロキシ・フル尺音楽・映画・AIがサーバー経由で動作します'
                              : 'Configure your backend server URL so Proxy, Full Music, Movies, and AI run reliably'}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Always-visible active backend target status */}
                    <div
                      className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
                        activeBackendUrl !== DEFAULT_BACKEND_URL
                          ? isLight
                            ? 'bg-amber-50 border-amber-300 text-amber-900'
                            : 'bg-amber-500/12 border-amber-400/35 text-amber-100'
                          : isLight
                          ? 'bg-slate-50 border-slate-200 text-slate-800'
                          : 'bg-black/30 border-white/10 text-white/90'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[10px] opacity-65 font-semibold">
                          {isJa ? '現在の接続先バックエンド' : 'Current Active Backend'}
                        </div>
                        <div className="font-mono text-[11.5px] break-all mt-0.5">
                          {activeBackendUrl}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold shrink-0 ${
                          activeBackendUrl !== DEFAULT_BACKEND_URL
                            ? isLight
                              ? 'bg-amber-200 text-amber-950'
                              : 'bg-amber-400/25 text-amber-200 border border-amber-300/40'
                            : isLight
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                        }`}
                      >
                        {activeBackendUrl !== DEFAULT_BACKEND_URL
                          ? isJa
                            ? 'カスタムURL使用中'
                            : 'Custom URL Active'
                          : isJa
                          ? '標準サーバー'
                          : 'Default Server'}
                      </span>
                    </div>

                    {/* Explicit opt-in toggle for custom backend URL */}
                    <div className="flex items-center justify-between gap-3 pt-0.5">
                      <label className="flex items-center gap-2.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={customBackendEnabled}
                          onChange={(e) => handleToggleCustomBackend(e.target.checked)}
                          className="w-4 h-4 accent-[var(--os-accent)] cursor-pointer"
                        />
                        <span className="text-xs font-semibold">
                          {isJa ? 'カスタムURLを使用する' : 'Use Custom Backend URL'}
                        </span>
                      </label>
                      {!customBackendEnabled && (
                        <span className="text-[10.5px] opacity-55">
                          {isJa ? '通常はOFFのまま標準サーバーを利用します' : 'Keep OFF to use the default server'}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2 pt-1">
                      <input
                        type="text"
                        inputMode="url"
                        value={koyebUrlInput}
                        disabled={!customBackendEnabled}
                        onChange={(e) => setKoyebUrlInput(e.target.value)}
                        placeholder={DEFAULT_BACKEND_URL}
                        className={`flex-1 min-w-0 px-3.5 py-2 rounded-xl text-xs font-mono border outline-none transition disabled:opacity-50 disabled:cursor-not-allowed ${
                          isLight
                            ? 'bg-white border-slate-300 text-slate-900 focus:border-sky-500'
                            : 'bg-black/40 border-white/15 text-white focus:border-cyan-400'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={handleSaveAndTestKoyebUrl}
                        disabled={!customBackendEnabled || koyebTestStatus === 'testing'}
                        className="px-4 py-2 rounded-xl bg-[var(--os-accent)] text-black text-xs font-bold shadow hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed shrink-0 whitespace-nowrap cursor-pointer"
                      >
                        {koyebTestStatus === 'testing'
                          ? isJa
                            ? '接続診断中...'
                            : 'Testing...'
                          : isJa
                          ? '保存して接続テスト'
                          : 'Save & Test'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setBackendBaseUrl(DEFAULT_BACKEND_URL, { enableCustom: false });
                          setActiveBackendUrl(DEFAULT_BACKEND_URL);
                          setCustomBackendEnabled(false);
                          setKoyebUrlInput(DEFAULT_BACKEND_URL);
                          setKoyebTestStatus('idle');
                          setKoyebDiagnostic(null);
                          setKoyebTestMessage(
                            isJa
                              ? `標準サーバー (${DEFAULT_BACKEND_URL}) に設定しました`
                              : `Reset to default server (${DEFAULT_BACKEND_URL})`
                          );
                          syncSwWithActiveBackend();
                        }}
                        className={`px-3 py-2 rounded-xl text-xs font-semibold shrink-0 whitespace-nowrap cursor-pointer ${
                          isLight ? 'bg-slate-200 text-slate-700 hover:bg-slate-300/80' : 'bg-white/10 text-white/80 hover:bg-white/15'
                        }`}
                      >
                        {isJa ? '初期値に戻す' : 'Reset'}
                      </button>
                    </div>

                    {koyebTestMessage && (
                      <div
                        className={`p-3 rounded-xl text-[11px] font-medium space-y-2 border ${
                          koyebTestStatus === 'success'
                            ? isLight
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : 'bg-emerald-500/10 border-emerald-400/25 text-emerald-300'
                            : koyebTestStatus === 'error'
                            ? isLight
                              ? 'bg-rose-50 border-rose-200 text-rose-800'
                              : 'bg-rose-500/10 border-rose-400/25 text-rose-300'
                            : isLight
                            ? 'bg-sky-50 border-sky-200 text-sky-800'
                            : 'bg-sky-500/10 border-sky-400/25 text-sky-300'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold">
                            {koyebDiagnostic
                              ? isJa
                                ? koyebDiagnostic.titleJa
                                : koyebDiagnostic.titleEn
                              : koyebTestMessage}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {koyebDiagnostic && koyebDiagnostic.ok && (
                              <span
                                className={`px-2 py-0.5 rounded font-mono text-[10px] whitespace-nowrap ${
                                  isLight ? 'bg-black/5 text-slate-800' : 'bg-black/30'
                                }`}
                              >
                                {`${isJa ? 'オンライン' : 'ONLINE'} · ${koyebDiagnostic.latencyMs}ms`}
                              </span>
                            )}
                            {koyebTestStatus === 'error' && (
                              <button
                                type="button"
                                onClick={handleSaveAndTestKoyebUrl}
                                className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold transition cursor-pointer flex items-center gap-1 ${
                                  isLight
                                    ? 'bg-rose-600 text-white hover:bg-rose-500'
                                    : 'bg-rose-500/30 hover:bg-rose-500/45 border border-rose-400/40 text-rose-100'
                                }`}
                              >
                                <Icon name="RefreshCw" size={11} fluent={false} />
                                <span>{isJa ? '再試行' : 'Retry'}</span>
                              </button>
                            )}
                          </div>
                        </div>
                        {koyebDiagnostic && (
                          <div className="opacity-90 leading-relaxed">
                            {isJa ? koyebDiagnostic.detailJa : koyebDiagnostic.detailEn}
                          </div>
                        )}
                        {koyebDiagnostic && !koyebDiagnostic.ok && (
                          <details className="pt-1 border-t border-current/15 text-[10.5px]">
                            <summary className="cursor-pointer opacity-75 hover:opacity-100 select-none">
                              {isJa ? '技術的な詳細を表示' : 'Show technical details'}
                            </summary>
                            <div
                              className={`mt-1.5 p-2 rounded-lg font-mono text-[10px] break-all space-y-0.5 ${
                                isLight ? 'bg-black/5 text-slate-700' : 'bg-black/35 text-white/80'
                              }`}
                            >
                              <div>
                                {isJa ? '種別' : 'Type'}: {koyebDiagnostic.errorType}
                                {koyebDiagnostic.statusCode ? ` (HTTP ${koyebDiagnostic.statusCode})` : ''}
                              </div>
                              <div>URL: {koyebDiagnostic.healthUrl || koyebDiagnostic.url}</div>
                              {koyebDiagnostic.technicalDetail && <div>{koyebDiagnostic.technicalDetail}</div>}
                            </div>
                          </details>
                        )}
                      </div>
                    )}
                  </div>

                  {/* GlassiumOS 6.0 Stealth Launch (about:blank / blob://) & Tab Cloaking */}
                  <div className={`${cardSurfaceClass} p-4 space-y-3 border border-indigo-400/30`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-indigo-500/20 border border-indigo-400/35 flex items-center justify-center text-indigo-300 shrink-0">
                          <Icon name="Shield" size={18} />
                        </div>
                        <div>
                          <div className="text-[13px] font-bold tracking-tight">
                            {isJa ? 'ステルス起動 ＆ タブ偽装（Tab Cloaking）' : 'Stealth Launch & Tab Cloaking'}
                          </div>
                          <div className="text-[11px] opacity-60">
                            {isJa
                              ? 'about:blank または blob:// タブで履歴を残さずフルスクリーン起動し、タブ名・アイコンを偽装します'
                              : 'Launch inside an about:blank or blob:// wrapper and cloak browser tab title & icon'}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => requestStealthLaunch('about-blank')}
                          className="os-hyper-dock-btn px-3 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                        >
                          {isJa ? 'about:blank で起動' : 'Launch about:blank'}
                        </button>
                        <button
                          type="button"
                          onClick={() => requestStealthLaunch('blob')}
                          className={`os-hyper-dock-btn px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border whitespace-nowrap ${
                            isLight
                              ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                              : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
                          }`}
                        >
                          {isJa ? 'blob:// で起動' : 'Launch blob://'}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const next: StealthCloakConfig = { ...stealthCfg, presetId: 'none' };
                          setStealthCfg(next);
                          applyTabCloak(next);
                          setStealthStatusMsg(isJa ? 'タブ表示を標準に戻しました。' : 'Restored default tab title.');
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                          stealthCfg.presetId === 'none'
                            ? 'bg-[var(--os-accent)] text-black'
                            : 'bg-white/10 hover:bg-white/15'
                        }`}
                      >
                        {isJa ? '標準' : 'Default'}
                      </button>
                      {CLOAK_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            const next: StealthCloakConfig = { ...stealthCfg, presetId: preset.id };
                            setStealthCfg(next);
                            applyTabCloak(next);
                            setStealthStatusMsg(
                              isJa
                                ? `タブを「${preset.title}」に偽装しました。`
                                : `Tab cloaked as "${preset.title}".`
                            );
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                            stealthCfg.presetId === preset.id
                              ? 'bg-[var(--os-accent)] text-black'
                              : 'bg-white/10 hover:bg-white/15'
                          }`}
                        >
                          {isJa ? preset.nameJa : preset.nameEn}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          const next: StealthCloakConfig = { ...stealthCfg, presetId: 'custom' };
                          setStealthCfg(next);
                          applyTabCloak(next);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                          stealthCfg.presetId === 'custom'
                            ? 'bg-[var(--os-accent)] text-black'
                            : 'bg-white/10 hover:bg-white/15'
                        }`}
                      >
                        {isJa ? 'カスタム' : 'Custom'}
                      </button>
                    </div>

                    {stealthCfg.presetId === 'custom' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={stealthCfg.customTitle}
                          onChange={(e) => {
                            const next = { ...stealthCfg, customTitle: e.target.value };
                            setStealthCfg(next);
                            applyTabCloak(next);
                          }}
                          placeholder={isJa ? '偽装タブタイトル' : 'Custom tab title'}
                          className="flex-1 min-w-[180px] os-glass-input rounded-xl px-3 py-1.5 text-xs outline-none"
                        />
                        <input
                          type="text"
                          value={stealthCfg.customFavicon}
                          onChange={(e) => {
                            const next = { ...stealthCfg, customFavicon: e.target.value };
                            setStealthCfg(next);
                            applyTabCloak(next);
                          }}
                          placeholder={isJa ? 'ファビコンURL（省略可）' : 'Favicon URL (optional)'}
                          className="flex-1 min-w-[180px] os-glass-input rounded-xl px-3 py-1.5 text-xs outline-none"
                        />
                      </div>
                    )}

                    {stealthAckVersion >= 0 && isStealthNoticeAcknowledged() && (
                      <div className="flex items-center justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setStealthNoticeAcknowledged(false);
                            setStealthAckVersion((v) => v + 1);
                            setStealthStatusMsg(
                              isJa
                                ? '次回ステルス起動時に注意表示をもう一度表示します。'
                                : 'The stealth notice will be shown again on next launch.'
                            );
                          }}
                          className="text-[11px] opacity-60 hover:opacity-100 underline cursor-pointer"
                        >
                          {isJa ? '起動前の注意表示を再表示する' : 'Show launch notice again'}
                        </button>
                      </div>
                    )}

                    {stealthStatusMsg && (
                      <div className="text-[11px] text-indigo-300 bg-indigo-500/10 border border-indigo-400/25 rounded-xl px-3 py-2">
                        {stealthStatusMsg}
                      </div>
                    )}
                  </div>
                </>
              ) : systemSubView === 'update' ? (
                /* ---------------- SYSTEM UPDATE (OTA) SUB-PAGE ---------------- */
                <div className="space-y-6">
                  {renderBreadcrumbHeader('システムアップデート', 'System Update', () => setSystemSubView('main'))}

                  <div className={`${cardSurfaceClass} p-5 space-y-4 border border-cyan-400/30`}>
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="flex items-start gap-3.5">
                        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500/30 to-cyan-500/15 border border-sky-400/40 flex items-center justify-center shrink-0 text-sky-300 shadow-inner">
                          <Icon name={otaStatus?.updateAvailable ? 'Download' : 'CheckCircle2'} size={22} />
                        </div>
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-bold tracking-tight">
                              {otaStatus?.updateAvailable
                                ? isJa
                                  ? '新しいシステムアップデートが利用可能です'
                                  : 'A new system update is available'
                                : isJa
                                ? 'お使いのシステムは最新です'
                                : 'Your system is up to date'}
                            </h3>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold border whitespace-nowrap ${
                                otaStatus?.updateAvailable
                                  ? isLight
                                    ? 'bg-cyan-50 border-cyan-300 text-cyan-800'
                                    : 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200'
                                  : isLight
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                  : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                              }`}
                            >
                              {otaStatus?.remote
                                ? `v${otaStatus.remote.version} · Build ${otaStatus.remote.build}`
                                : `v${CURRENT_OS_VERSION} · Build ${CURRENT_OS_BUILD}`}
                            </span>
                          </div>
                          <p className="text-xs opacity-70">
                            {isJa
                              ? `現在のクライアント: ${CURRENT_OS_CODENAME}（v${CURRENT_OS_VERSION} / Build ${CURRENT_OS_BUILD}）`
                              : `Current client: ${CURRENT_OS_CODENAME} (v${CURRENT_OS_VERSION} / Build ${CURRENT_OS_BUILD})`}
                          </p>
                          <p className="text-[11px] opacity-55 font-mono">
                            {isJa ? '保存済み履歴バージョン: ' : 'Stored client version: '}
                            {otaStatus?.storedVersion
                              ? `v${otaStatus.storedVersion}${otaStatus.storedBuild ? ` (Build ${otaStatus.storedBuild})` : ''}`
                              : isJa
                              ? '未記録（旧セッション）'
                              : 'Unrecorded (Legacy session)'}
                            {otaStatus?.checkedAt
                              ? ` · ${isJa ? '最終確認: ' : 'Last checked: '}${new Date(otaStatus.checkedAt).toLocaleTimeString(isJa ? 'ja-JP' : 'en-US')}`
                              : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={checkingOta || applyingOta}
                          onClick={async () => {
                            playSound('click');
                            setCheckingOta(true);
                            try {
                              const res = await refreshOtaStatus();
                              if (res.updateAvailable) {
                                addNotification({
                                  title: isJa ? 'システムアップデート' : 'System Update',
                                  message: isJa
                                    ? '新しいシステムアップデートが利用可能です。'
                                    : 'A new system update is available.',
                                  time: isJa ? 'たった今' : 'Just now',
                                  app: isJa ? 'システム' : 'System',
                                  appId: 'settings',
                                  icon: 'Download',
                                });
                              }
                            } finally {
                              setCheckingOta(false);
                            }
                          }}
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer border ${
                            isLight
                              ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                              : 'bg-white/10 border-white/15 text-white hover:bg-white/15'
                          }`}
                        >
                          {checkingOta
                            ? isJa
                              ? '確認中...'
                              : 'Checking...'
                            : isJa
                            ? 'アップデートを確認'
                            : 'Check for Updates'}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            playSound('click');
                            window.dispatchEvent(new CustomEvent('glassium-replay-boot-3d'));
                          }}
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer border flex items-center gap-1.5 ${
                            isLight
                              ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                              : 'bg-white/10 border-white/15 text-cyan-200 hover:bg-white/15'
                          }`}
                        >
                          <Icon name="Sparkles" size={14} />
                          <span>{isJa ? '3D起動演出を再生' : 'Replay 3D Boot'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={applyingOta}
                          onClick={async () => {
                            playSound('click');
                            setApplyingOta(true);
                            await applyOtaUpdateAndReload(otaStatus?.remote);
                          }}
                          className="px-4 py-2 rounded-xl bg-[var(--os-accent)] text-black text-xs font-black shadow-lg hover:brightness-110 transition cursor-pointer flex items-center gap-1.5"
                        >
                          <Icon name="RefreshCw" size={14} className={applyingOta ? 'animate-spin' : ''} />
                          <span>
                            {applyingOta
                              ? isJa
                                ? 'キャッシュを消去して再起動中...'
                                : 'Clearing cache & restarting...'
                              : isJa
                              ? '今すぐ再起動してアップデート'
                              : 'Restart & Update Now'}
                          </span>
                        </button>
                      </div>
                    </div>

                    {otaStatus?.error && (
                      <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-400/30 text-[11px] text-amber-200">
                        {isJa
                          ? `バージョンマニフェストの取得中にエラーが発生しました（${otaStatus.error}）。キャッシュクリア再起動で最新版の再取得を試行できます。`
                          : `Unable to fetch version manifest (${otaStatus.error}). You can still run a cache-clearing restart.`}
                      </div>
                    )}

                    {otaStatus?.remote && (
                      <div className="pt-3 border-t border-white/10 space-y-2">
                        <div className="text-xs font-bold">
                          {isJa
                            ? `${otaStatus.remote.codename || 'GlassiumOS'} (v${otaStatus.remote.version}) の主な更新内容`
                            : `What's new in ${otaStatus.remote.codename || 'GlassiumOS'} (v${otaStatus.remote.version})`}
                        </div>
                        <ul className="space-y-1 pl-4 list-disc text-xs opacity-80 leading-relaxed">
                          {(isJa
                            ? otaStatus.remote.releaseNotes || []
                            : otaStatus.remote.releaseNotesEn || otaStatus.remote.releaseNotes || []
                          ).map((note, idx) => (
                            <li key={idx}>{note}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* Full Release History inside System Update */}
                  <div className={`${cardSurfaceClass} p-4 space-y-3`}>
                    <div className="text-xs font-bold border-b border-white/10 pb-2">
                      {isJa ? '過去のアップデート履歴' : 'Previous Update History'}
                    </div>
                    <div className="space-y-2 text-xs">
                      {OS_UPDATE_HISTORY.map((rel) => {
                        const changes = isJa ? rel.changesJa : rel.changesEn;
                        return (
                          <div
                            key={rel.version}
                            className={`rounded-xl border p-3 space-y-1.5 ${
                              isLight
                                ? 'bg-white/60 border-slate-300/70'
                                : 'bg-white/[0.03] border-white/10'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span className={`px-2 py-0.5 rounded border text-[10px] font-mono font-bold shrink-0 ${rel.tagColor}`}>
                                {rel.version}
                              </span>
                              <span className="font-bold">{isJa ? rel.titleJa : rel.titleEn}</span>
                            </div>
                            <p className="text-[11px] opacity-75 leading-relaxed">
                              {isJa ? rel.summaryJa : rel.summaryEn}
                            </p>
                            <ul className="space-y-0.5 pl-4 list-disc text-[11px] opacity-80 leading-relaxed">
                              {changes.map((line, i) => (
                                <li key={i}>{line}</li>
                              ))}
                            </ul>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : systemSubView === 'display' ? (
                /* ---------------- DISPLAY & WALLPAPERS SUB-PAGE ---------------- */
                <div className="space-y-6">
                  {renderBreadcrumbHeader('ディスプレイと背景', 'Display & Wallpapers', () => setSystemSubView('main'))}

                  {/* 0. Dynamic World Wallpaper Control Studio (Location, Terrain, Weather & Snow Accumulation) */}
                  <div className={`${cardSurfaceClass} p-4 space-y-3 border border-cyan-400/30`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-[13px] font-bold tracking-tight">
                            {isJa ? '季節・場所・天候・積雪ライブ壁紙' : 'Dynamic World Live Wallpaper'}
                          </h3>
                        </div>
                        <p className="text-[11px] opacity-65 mt-0.5">
                          {isJa
                            ? '場所設定に応じて都市部・郊外平原・山岳部に地形が変化し、全12種の天候や積雪量の増加がリアルタイムに反映されます'
                            : 'Terrain adapts to city, plains, or mountain locations while 12 weather states and snow depth update in real time'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          playSound('click');
                          setSelectedCustomId(null);
                          setWallpaper('dynamic-world');
                        }}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                          wallpaper === 'dynamic-world' && !selectedCustomId
                            ? 'bg-[var(--os-accent)] text-black shadow-md'
                            : 'bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/30'
                        }`}
                      >
                        {wallpaper === 'dynamic-world' && !selectedCustomId
                          ? isJa
                            ? '✓ 適用中'
                            : '✓ Active'
                          : isJa
                          ? 'この動的背景を適用'
                          : 'Apply Wallpaper'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 text-xs">
                      <div>
                        <label className="block text-[10px] opacity-65 mb-1 font-semibold">
                          {isJa ? '📍 場所設定' : '📍 Location'}
                        </label>
                        <select
                          value={dynWorldCfg.locationId}
                          onChange={(e) => {
                            setSelectedCustomId(null);
                            setWallpaper('dynamic-world');
                            updateDynWorld({ locationId: e.target.value });
                          }}
                          className={`w-full p-2 rounded-lg text-xs border outline-none ${
                            isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                          }`}
                        >
                          {DYNAMIC_LOCATION_PRESETS.map((p) => (
                            <option key={p.id} value={p.id}>
                              {isJa ? p.labelJa : p.labelEn}
                            </option>
                          ))}
                        </select>
                        {dynWorldCfg.locationId === 'custom' && (
                          <input
                            type="text"
                            value={dynWorldCfg.customLocationName || ''}
                            onChange={(e) => {
                              setSelectedCustomId(null);
                              setWallpaper('dynamic-world');
                              updateDynWorld({ customLocationName: e.target.value });
                            }}
                            placeholder={isJa ? '例: さいたま / 渋谷 / 軽井沢...' : 'e.g. Tokyo, Seattle, Zurich...'}
                            className={`mt-1.5 w-full p-1.5 rounded-lg text-xs border outline-none ${
                              isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                            }`}
                          />
                        )}
                      </div>

                      <div>
                        <label className="block text-[10px] opacity-65 mb-1 font-semibold">
                          {isJa ? '🏞️ 地形・街並みスタイル' : '🏞️ Terrain Style'}
                        </label>
                        <select
                          value={dynWorldCfg.terrainType}
                          onChange={(e) => {
                            setSelectedCustomId(null);
                            setWallpaper('dynamic-world');
                            updateDynWorld({
                              terrainType: e.target.value as DynamicWorldWallpaperConfig['terrainType'],
                            });
                          }}
                          className={`w-full p-2 rounded-lg text-xs border outline-none ${
                            isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                          }`}
                        >
                          <option value="auto">{isJa ? '🔄 場所から自動判定' : '🔄 Auto by Location'}</option>
                          <option value="suburban-plains">{isJa ? '🌾 埼玉・郊外平原' : '🌾 Suburban Plains'}</option>
                          <option value="urban">{isJa ? '🏙️ 都市部（高層ビル・街並み）' : '🏙️ Urban Skyline'}</option>
                          <option value="mountain">{isJa ? '⛰️ 山岳部（連なる山々）' : '⛰️ Mountainous Peaks'}</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] opacity-65 mb-1 font-semibold">
                          {isJa ? '🌦️ 天候（全12種・自動連動）' : '🌦️ Weather (12 Modes & Auto Sync)'}
                        </label>
                        <select
                          value={dynWorldCfg.weather}
                          onChange={(e) => {
                            setSelectedCustomId(null);
                            setWallpaper('dynamic-world');
                            const nextW = e.target.value as DynamicWorldWallpaperConfig['weather'];
                            updateDynWorld({
                              weather: nextW,
                              ...(nextW === 'HeavySnow' && dynWorldCfg.snowAccumulation < 40
                                ? { snowAccumulation: 65 }
                                : nextW === 'Snow' && dynWorldCfg.snowAccumulation < 15
                                ? { snowAccumulation: 30 }
                                : {}),
                            });
                          }}
                          className={`w-full p-2 rounded-lg text-xs border outline-none ${
                            isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                          }`}
                        >
                          <option value="auto">{isJa ? '🔄 現地の天気に自動連動' : '🔄 Auto Live Weather'}</option>
                          <option value="Sunny">{isJa ? '☀️ 快晴' : '☀️ Sunny'}</option>
                          <option value="PartlyCloudy">{isJa ? '🌤️ 晴れ時々曇り' : '🌤️ Partly Cloudy'}</option>
                          <option value="Cloudy">{isJa ? '☁️ 曇天' : '☁️ Cloudy'}</option>
                          <option value="LightRain">{isJa ? '🌦️ 小雨・霧雨' : '🌦️ Light Rain'}</option>
                          <option value="Rainy">{isJa ? '🌧️ 雨' : '🌧️ Rainy'}</option>
                          <option value="HeavyRain">{isJa ? '⛈️ 豪雨・暴風雨' : '⛈️ Heavy Rain'}</option>
                          <option value="Thunderstorm">{isJa ? '⚡ 雷雨・稲妻' : '⚡ Thunderstorm'}</option>
                          <option value="Fog">{isJa ? '🌫️ 霧・濃霧' : '🌫️ Fog'}</option>
                          <option value="Snow">{isJa ? '❄️ 雪' : '❄️ Snow'}</option>
                          <option value="HeavySnow">{isJa ? '🌨️ 大雪・吹雪' : '🌨️ Heavy Snow'}</option>
                          <option value="Sunshower">{isJa ? '🌈 天気雨・虹' : '🌈 Sunshower & Rainbow'}</option>
                          <option value="Aurora">{isJa ? '🌌 オーロラ' : '🌌 Aurora'}</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1 text-xs">
                      <div>
                        <label className="block text-[10px] opacity-65 mb-1 font-semibold">
                          {isJa ? `❄️ 積雪量 (${Math.round(dynWorldCfg.snowAccumulation)}%)` : `❄️ Snow Depth (${Math.round(dynWorldCfg.snowAccumulation)}%)`}
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            value={dynWorldCfg.snowAccumulation}
                            onChange={(e) => {
                              setSelectedCustomId(null);
                              setWallpaper('dynamic-world');
                              updateDynWorld({ snowAccumulation: Number(e.target.value) });
                            }}
                            className="flex-1 accent-cyan-400"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCustomId(null);
                              setWallpaper('dynamic-world');
                              updateDynWorld({
                                snowAccumulation: dynWorldCfg.snowAccumulation >= 80 ? 0 : 85,
                              });
                            }}
                            className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-[10px] font-mono font-bold"
                          >
                            {dynWorldCfg.snowAccumulation >= 80
                              ? isJa
                                ? '除雪'
                                : 'Clear'
                              : isJa
                              ? '豪雪'
                              : 'Deep'}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] opacity-65 mb-1 font-semibold">
                          {isJa ? '季節' : 'Season'}
                        </label>
                        <select
                          value={dynWorldCfg.season}
                          onChange={(e) => {
                            setSelectedCustomId(null);
                            setWallpaper('dynamic-world');
                            updateDynWorld({ season: e.target.value as DynamicWorldWallpaperConfig['season'] });
                          }}
                          className={`w-full p-2 rounded-lg text-xs border outline-none ${
                            isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                          }`}
                        >
                          <option value="auto">{isJa ? '自動（現在の月）' : 'Auto (Current Month)'}</option>
                          <option value="spring">{isJa ? '春（桜吹雪）' : 'Spring (Sakura)'}</option>
                          <option value="summer">{isJa ? '夏（新緑・蛍）' : 'Summer (Lush)'}</option>
                          <option value="autumn">{isJa ? '秋（紅葉・落ち葉）' : 'Autumn (Foliage)'}</option>
                          <option value="winter">{isJa ? '冬（銀世界・雪）' : 'Winter (Snow)'}</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] opacity-65 mb-1 font-semibold">
                          {isJa
                            ? `風速 (${dynWorldCfg.windSpeedMs.toFixed(1)} m/s) / 風向 (${dynWorldCfg.windDirection})`
                            : `Wind (${dynWorldCfg.windSpeedMs.toFixed(1)} m/s · ${dynWorldCfg.windDirection})`}
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="range"
                            min={0}
                            max={30}
                            step={0.5}
                            value={dynWorldCfg.windSpeedMs}
                            onChange={(e) => {
                              setSelectedCustomId(null);
                              setWallpaper('dynamic-world');
                              updateDynWorld({ autoSyncLiveWeather: false, windSpeedMs: Number(e.target.value) });
                            }}
                            className="flex-1 accent-cyan-400"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateDynWorld({
                                windDirection: dynWorldCfg.windDirection === 'W→E' ? 'E→W' : 'W→E',
                              })
                            }
                            className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-[10px] font-mono font-bold"
                          >
                            {dynWorldCfg.windDirection}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] opacity-65 mb-1 font-semibold">
                          {isJa ? '時間帯' : 'Time of Day'}
                        </label>
                        <select
                          value={dynWorldCfg.timeOfDay}
                          onChange={(e) => {
                            setSelectedCustomId(null);
                            setWallpaper('dynamic-world');
                            updateDynWorld({ timeOfDay: e.target.value as DynamicWorldWallpaperConfig['timeOfDay'] });
                          }}
                          className={`w-full p-2 rounded-lg text-xs border outline-none ${
                            isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                          }`}
                        >
                          <option value="auto">{isJa ? '自動（現在時刻連動）' : 'Auto (Live Clock)'}</option>
                          <option value="dawn">{isJa ? '🌅 夜明け・朝焼け' : '🌅 Dawn'}</option>
                          <option value="day">{isJa ? '☀️ 昼（青空）' : '☀️ Daytime'}</option>
                          <option value="dusk">{isJa ? '🌇 夕暮れ' : '🌇 Sunset'}</option>
                          <option value="night">{isJa ? '🌙 夜・星空' : '🌙 Night'}</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* 0B. Bing Daily Nature Wallpaper Studio */}
                  <div className={`${cardSurfaceClass} p-4 space-y-3.5 border border-emerald-400/30`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-mono font-bold">
                            {isJa ? '日替わり自然' : 'BING DAILY'}
                          </span>
                          <h3 className="text-[13px] font-bold tracking-tight">
                            {isJa
                              ? 'Bing 日替わり自然壁紙（デスクトップ背景・ロック画面対応）'
                              : 'Bing Daily Nature Wallpapers (Desktop & Lock Screen)'}
                          </h3>
                        </div>
                        <p className="text-[11px] opacity-65 mt-0.5">
                          {isJa
                            ? 'マルチCDN構成で安定表示でき、デスクトップ背景にもロック画面にもワンクリックで設定できます。'
                            : 'Reliable multi-CDN gallery ready to apply to your desktop or lock screen in one click.'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            playSound('click');
                            setSelectedCustomId(null);
                            setWallpaper('bing');
                            addNotification({
                              title: isJa ? 'デスクトップ壁紙' : 'Desktop Wallpaper',
                              message: isJa
                                ? 'デスクトップ背景を「Bing 日替わり自然壁紙」に設定しました。'
                                : 'Set desktop background to Bing Daily Nature.',
                            });
                          }}
                          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                            wallpaper === 'bing' && !selectedCustomId
                              ? 'bg-[var(--os-accent)] text-black shadow-md'
                              : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-400/30'
                          }`}
                        >
                          {wallpaper === 'bing' && !selectedCustomId
                            ? isJa
                              ? '✓ デスクトップ適用中'
                              : '✓ Desktop Active'
                            : isJa
                            ? 'デスクトップ背景に適用'
                            : 'Set as Desktop'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            playSound('click');
                            updateLockWallpaper({ mode: 'bing', bingIndex: desktopBingIdx });
                            addNotification({
                              title: isJa ? 'ロック画面' : 'Lock Screen',
                              message: isJa
                                ? 'ロック画面の壁紙を「Bing 日替わり自然壁紙」に設定しました。'
                                : 'Set lock screen wallpaper to Bing Daily Nature.',
                            });
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                            lockWallCfg.mode === 'bing'
                              ? 'bg-cyan-400 text-slate-950 shadow-md'
                              : 'bg-white/10 hover:bg-white/15 text-white/85 border border-white/15'
                          }`}
                        >
                          {lockWallCfg.mode === 'bing'
                            ? isJa
                              ? '✓ ロック画面適用中'
                              : '✓ Lock Screen Active'
                            : isJa
                            ? 'ロック画面にも適用'
                            : 'Set as Lock Screen'}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
                      {bingList.map((item, idx) => {
                        const isDesktopActive =
                          wallpaper === 'bing' && !selectedCustomId && desktopBingIdx === idx;
                        const isLockActive =
                          lockWallCfg.mode === 'bing' && lockWallCfg.bingIndex === idx;
                        return (
                          <div
                            key={item.startdate || idx}
                            className={`group relative rounded-xl overflow-hidden border transition h-28 flex flex-col justify-between p-2.5 ${
                              isDesktopActive || isLockActive
                                ? 'border-[var(--os-accent)] ring-2 ring-[var(--os-accent)]'
                                : 'border-white/15 opacity-90 hover:opacity-100'
                            }`}
                          >
                            <img
                              src={item.rawUrl || item.url}
                              alt={isJa ? item.title : item.titleEn || item.title}
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                const imgEl = e.currentTarget;
                                if (item.backupUrl && imgEl.src !== item.backupUrl) {
                                  imgEl.src = item.backupUrl;
                                } else {
                                  imgEl.src = makeFallbackNatureSvgDataUri(idx);
                                }
                              }}
                              className="absolute inset-0 w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/40" />

                            <div className="relative z-10 flex items-center justify-between gap-1">
                              <span className="px-1.5 py-0.5 rounded bg-black/65 text-[9px] font-mono text-emerald-300 font-bold">
                                #{idx + 1}
                              </span>
                              <div className="flex items-center gap-1">
                                {isDesktopActive && (
                                  <span className="px-1.5 py-0.5 rounded bg-[var(--os-accent)] text-black text-[9px] font-bold">
                                    {isJa ? 'デスクトップ' : 'Desktop'}
                                  </span>
                                )}
                                {isLockActive && (
                                  <span className="px-1.5 py-0.5 rounded bg-cyan-400 text-slate-950 text-[9px] font-bold">
                                    {isJa ? 'ロック' : 'Lock'}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="relative z-10 space-y-1.5">
                              <div className="text-[11px] font-bold text-white truncate drop-shadow">
                                {isJa ? item.title : item.titleEn || item.title}
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    playSound('click');
                                    setSelectedCustomId(null);
                                    setWallpaper('bing');
                                    setDesktopBingIndex(idx);
                                    setDesktopBingIdxState(idx);
                                  }}
                                  className="flex-1 py-1 px-1.5 rounded bg-white/20 hover:bg-[var(--os-accent)] hover:text-black text-white text-[10px] font-bold transition cursor-pointer"
                                >
                                  {isJa ? 'デスクトップに設定' : 'Desktop'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    playSound('click');
                                    updateLockWallpaper({ mode: 'bing', bingIndex: idx });
                                  }}
                                  className="py-1 px-2 rounded bg-black/60 hover:bg-cyan-400 hover:text-slate-950 text-cyan-200 text-[10px] font-bold transition cursor-pointer"
                                  title={isJa ? 'ロック画面に設定' : 'Set as Lock Screen'}
                                >
                                  {isJa ? 'ロック画面' : 'Lock'}
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* 0C. Lock Screen Wallpaper Customization Studio */}
                  <div className={`${cardSurfaceClass} p-4 space-y-3.5 border border-sky-400/30`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/40 text-sky-300 text-[10px] font-mono font-bold">
                            {isJa ? 'ロック画面' : 'LOCK SCREEN'}
                          </span>
                          <h3 className="text-[13px] font-bold tracking-tight">
                            {isJa ? 'ロック画面の壁紙設定' : 'Lock Screen Wallpaper'}
                          </h3>
                        </div>
                        <p className="text-[11px] opacity-65 mt-0.5">
                          {isJa
                            ? 'ロック画面の背景を「Bing 日替わり」「デスクトップ同期」「プリセット」「3D 深度テーマ」「カスタム画像」から設定できます'
                            : 'Choose Bing Daily, Desktop Sync, System Presets, 3D Depth Mountain, or a Custom Image for your lock screen'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => lockSystem()}
                        className="px-3 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/30 text-sky-200 text-xs font-bold transition cursor-pointer flex items-center gap-1.5"
                      >
                        <Icon name="Lock" size={13} />
                        <span>{isJa ? 'ロック画面をプレビュー' : 'Preview Lock Screen'}</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                      {(
                        [
                          { id: 'bing' as LockWallpaperMode, labelJa: '🏞️ Bing 日替わり', labelEn: '🏞️ Bing Daily', subJa: '自然風景 (6枚)', subEn: '6 Nature Photos' },
                          { id: 'sync-desktop' as LockWallpaperMode, labelJa: '🖥️ デスクトップ同期', labelEn: '🖥️ Sync Desktop', subJa: '同じ壁紙を使用', subEn: 'Mirror Desktop' },
                          { id: 'preset' as LockWallpaperMode, labelJa: '🎨 プリセット壁紙', labelEn: '🎨 System Preset', subJa: 'システム壁紙', subEn: 'Built-in Gradients' },
                          { id: 'depth' as LockWallpaperMode, labelJa: '🏔️ 3D 深度山岳', labelEn: '🏔️ 3D Depth', subJa: 'グラデーション', subEn: 'Layered Ridge' },
                          { id: 'custom' as LockWallpaperMode, labelJa: '🖼️ カスタム画像', labelEn: '🖼️ Custom Image', subJa: '好きな画像を設定', subEn: 'Upload Photo' },
                        ] as const
                      ).map((m) => {
                        const active = lockWallCfg.mode === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              playSound('click');
                              updateLockWallpaper({ mode: m.id });
                            }}
                            className={`p-2.5 rounded-xl text-left border transition cursor-pointer flex flex-col justify-between ${
                              active
                                ? 'bg-[var(--os-accent)] text-black font-bold border-transparent shadow-md'
                                : isLight
                                ? 'bg-slate-200/70 hover:bg-slate-300/70 text-slate-800 border-slate-300'
                                : 'bg-white/5 hover:bg-white/10 text-white border-white/10'
                            }`}
                          >
                            <div className="text-xs font-bold">{isJa ? m.labelJa : m.labelEn}</div>
                            <div className={`text-[10px] mt-0.5 ${active ? 'opacity-85' : 'opacity-55'}`}>
                              {isJa ? m.subJa : m.subEn}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {lockWallCfg.mode === 'preset' && (
                      <div className="pt-2 border-t border-white/10">
                        <label className="block text-[11px] font-bold mb-2 opacity-80">
                          {isJa
                            ? 'ロック画面に表示するシステム壁紙プリセットを選択:'
                            : 'Select a System Wallpaper preset for the Lock Screen:'}
                        </label>
                        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                          {WALLPAPER_KEYS.map((k) => {
                            const wp = WALLPAPERS[k];
                            const selected = lockWallCfg.presetWallpaper === k;
                            return (
                              <button
                                key={k}
                                type="button"
                                onClick={() => {
                                  playSound('click');
                                  updateLockWallpaper({ mode: 'preset', presetWallpaper: k });
                                }}
                                style={{ background: wp?.preview || 'linear-gradient(135deg, #0f172a, #1e1b4b)' }}
                                className={`p-2 rounded-lg text-left h-14 flex flex-col justify-end relative overflow-hidden border ${
                                  selected
                                    ? 'border-[var(--os-accent)] ring-2 ring-[var(--os-accent)]'
                                    : 'border-white/15 opacity-85 hover:opacity-100'
                                }`}
                              >
                                <span
                                  style={{ color: '#ffffff', textShadow: '0 1px 3px rgba(0,0,0,0.9)' }}
                                  className="text-[10px] font-bold truncate"
                                >
                                  {getWallpaperLabel(k, isJa)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {lockWallCfg.mode === 'depth' && (
                      <div className="pt-2 border-t border-white/10">
                        <label className="block text-[11px] font-bold mb-2 opacity-80">
                          {isJa
                            ? 'ロック画面の 3D 深度マウンテン背景テーマを選択:'
                            : 'Select Lock Screen 3D Depth Mountain theme:'}
                        </label>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                          {(
                            [
                              { id: 'alpine', labelJa: '🏔️ アルパイン・蒼氷', labelEn: '🏔️ Alpine Ridge' },
                              { id: 'aurora', labelJa: '🌌 オーロラ・極光', labelEn: '🌌 Aurora Crest' },
                              { id: 'cyber-arch', labelJa: '🔮 サイバーアーク・紫電', labelEn: '🔮 Cyber Arch' },
                              { id: 'golden-dusk', labelJa: '🌇 ゴールデン・夕凪', labelEn: '🌇 Golden Dusk' },
                            ] as const
                          ).map((sc) => (
                            <button
                              key={sc.id}
                              type="button"
                              onClick={() => {
                                playSound('click');
                                updateLockWallpaper({ mode: 'depth', depthScene: sc.id });
                              }}
                              className={`p-2.5 rounded-xl font-bold text-center border transition cursor-pointer ${
                                lockWallCfg.depthScene === sc.id
                                  ? 'bg-[var(--os-accent)] text-black border-transparent'
                                  : 'bg-white/5 hover:bg-white/10 border-white/10'
                              }`}
                            >
                              {isJa ? sc.labelJa : sc.labelEn}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {lockWallCfg.mode === 'custom' && (
                      <div className="pt-2 border-t border-white/10 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] opacity-80">
                            {lockWallCfg.customImageUrl
                              ? isJa
                                ? `現在のロック画面画像: ${lockWallCfg.customImageName || 'カスタム画像'}`
                                : `Current lock screen photo: ${lockWallCfg.customImageName || 'Custom Photo'}`
                              : isJa
                              ? 'ロック画面用の画像をアップロードするか、下のカスタム壁紙から選択してください'
                              : 'Upload an image for the lock screen or choose from your custom wallpapers below'}
                          </span>
                          <button
                            type="button"
                            onClick={() => lockWallpaperInputRef.current?.click()}
                            className="px-3 py-1.5 rounded-xl bg-[var(--os-accent)] text-black text-xs font-bold shadow hover:brightness-110 cursor-pointer"
                          >
                            {isJa ? 'ロック画面用の画像をアップロード' : 'Upload Lock Screen Image'}
                          </button>
                          <input
                            ref={lockWallpaperInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handleLockWallpaperUpload}
                            className="hidden"
                          />
                        </div>
                        {customWallpapers.length > 0 && (
                          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                            {customWallpapers.map((cw) => (
                              <button
                                key={cw.id}
                                type="button"
                                onClick={() => {
                                  playSound('click');
                                  updateLockWallpaper({
                                    mode: 'custom',
                                    customImageUrl: cw.dataUrl,
                                    customImageName: cw.name,
                                  });
                                }}
                                style={{
                                  backgroundImage: `url(${cw.dataUrl})`,
                                  backgroundSize: 'cover',
                                  backgroundPosition: 'center',
                                }}
                                className={`h-16 rounded-lg p-2 flex items-end border ${
                                  lockWallCfg.customImageUrl === cw.dataUrl
                                    ? 'border-[var(--os-accent)] ring-2 ring-[var(--os-accent)]'
                                    : 'border-white/15 opacity-85 hover:opacity-100'
                                }`}
                              >
                                <span className="text-[10px] font-bold text-white bg-black/60 px-1.5 py-0.5 rounded truncate">
                                  {cw.name}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 1. Built-In Wallpapers with Guaranteed Inline CSS Previews */}
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <div>
                        <h3 className="text-[13px] font-bold tracking-tight">
                          {isJa ? 'システム壁紙コレクション' : 'System Wallpapers'}
                        </h3>
                        <p className="text-[11px] opacity-50 mt-0.5">
                          {isJa
                            ? 'クリックすると即座にデスクトップ背景へ反映されます'
                            : 'Select a preset to apply immediately to your desktop'}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {WALLPAPER_KEYS.map((k) => {
                        const wp = WALLPAPERS[k];
                        const selected = wallpaper === k && !selectedCustomId;
                        return (
                          <button
                            key={k}
                            type="button"
                            onClick={() => {
                              playSound('click');
                              setSelectedCustomId(null);
                              setWallpaper(k);
                            }}
                            style={{ background: wp?.preview || 'linear-gradient(135deg, #0f172a, #1e1b4b)' }}
                            className={`p-3 text-left transition relative overflow-hidden flex flex-col justify-between h-24 ${
                              selected
                                ? 'border-t-2 border-t-[var(--os-accent)] ring-2 ring-[var(--os-accent)]'
                                : 'opacity-90 hover:opacity-100'
                            }`}
                          >
                            {/* Subtle visual horizon wave inside preview */}
                            <svg
                              viewBox="0 0 200 60"
                              className="pointer-events-none absolute inset-x-0 bottom-0 w-full h-12 opacity-35"
                              preserveAspectRatio="none"
                            >
                              <path
                                d="M0,30 C50,10 150,50 200,20 L200,60 L0,60 Z"
                                fill="rgba(255,255,255,0.22)"
                              />
                            </svg>

                            <div className="relative z-10 flex items-center justify-between">
                              <span
                                style={{ backgroundColor: 'rgba(0,0,0,0.65)', color: '#ffffff' }}
                                className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5"
                              >
                                {k}
                              </span>
                              {selected && (
                                <span
                                  style={{ backgroundColor: 'rgba(0,0,0,0.65)', color: '#38bdf8' }}
                                  className="p-0.5 rounded-full"
                                >
                                  <Icon name="CheckCircle2" size={16} />
                                </span>
                              )}
                            </div>
                            <div
                              style={{ color: '#ffffff', textShadow: '0 1px 4px rgba(0,0,0,0.85)' }}
                              className="relative z-10 text-xs font-bold truncate"
                            >
                              {getWallpaperLabel(k, isJa)}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 2. Custom Uploaded Wallpapers */}
                  <div className={`pt-5 border-t space-y-3 ${isLight ? 'border-slate-300' : 'border-white/10'}`}>
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-xs font-bold">
                          {isJa ? 'カスタム壁紙のアップロード' : 'Upload Custom Wallpaper'}
                        </h3>
                        <p className="text-[11px] opacity-60">
                          {isJa
                            ? 'お好みの画像ファイルをデスクトップ壁紙として追加・選択します'
                            : 'Add and select your own image files as desktop backgrounds'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-3.5 py-1.5 bg-[var(--os-accent)] text-black text-xs font-bold shadow hover:brightness-110"
                      >
                        {isJa ? '画像をアップロード' : 'Upload Image'}
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleCustomWallpaperUpload}
                        className="hidden"
                      />
                    </div>

                    {customWallpapers.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
                        {customWallpapers.map((cw) => {
                          const isSelected = selectedCustomId === cw.id;
                          return (
                            <button
                              key={cw.id}
                              type="button"
                              onClick={() => {
                                playSound('click');
                                setSelectedCustomId(cw.id);
                              }}
                              style={{
                                backgroundImage: `url(${cw.dataUrl})`,
                                backgroundSize: 'cover',
                                backgroundPosition: 'center',
                              }}
                              className={`p-3 text-left transition relative overflow-hidden flex flex-col justify-between h-24 ${
                                isSelected ? 'ring-2 ring-[var(--os-accent)]' : 'opacity-90 hover:opacity-100'
                              }`}
                            >
                              <div className="relative z-10 flex items-center justify-between">
                                <span
                                  style={{ backgroundColor: 'rgba(0,0,0,0.65)', color: '#ffffff' }}
                                  className="text-[10px] font-bold px-2 py-0.5"
                                >
                                  {isJa ? 'カスタム' : 'CUSTOM'}
                                </span>
                                {isSelected && (
                                  <span
                                    style={{ backgroundColor: 'rgba(0,0,0,0.65)', color: '#38bdf8' }}
                                    className="p-0.5 rounded-full"
                                  >
                                    <Icon name="CheckCircle2" size={16} />
                                  </span>
                                )}
                              </div>
                              <div
                                style={{ color: '#ffffff', textShadow: '0 1px 4px rgba(0,0,0,0.9)' }}
                                className="relative z-10 text-xs font-bold truncate"
                              >
                                {cw.name}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 3. Restored 2-Versions-Ago Default Live2D Wallpapers (5 Colors) + Current 10 Presets */}
                  <div className={`pt-5 border-t space-y-4 ${isLight ? 'border-slate-300' : 'border-white/10'}`}>
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-xs font-bold">
                          {isJa ? '復刻デフォルト Live2D 壁紙（全5色）' : 'Restored Default Live2D Wallpapers (5 Colors)'}
                        </h3>
                        <p className="text-[11px] opacity-60">
                          {isJa
                            ? '過去の標準だった Live2D シルクオーロラ壁紙コレクション'
                            : 'Classic signature Live2D silk aurora wallpaper presets'}
                        </p>
                      </div>
                      <ToggleSwitch checked={auroraParticles} onChange={setAuroraParticles} />
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {RESTORED_DEFAULT_LIVE2D_PALETTES.map((p) => {
                        const selected = wallpaper === 'live2d' && !selectedCustomId && auroraColor === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              playSound('click');
                              setSelectedCustomId(null);
                              setWallpaper('live2d');
                              setAuroraColor(p.id);
                            }}
                            style={{ background: p.cssGradient }}
                            className={`p-3 text-left transition relative overflow-hidden h-24 flex flex-col justify-between ${
                              selected
                                ? 'border-t-2 border-t-[var(--os-accent)] ring-2 ring-[var(--os-accent)]'
                                : 'opacity-90 hover:opacity-100'
                            }`}
                          >
                            <svg
                              viewBox="0 0 200 60"
                              className="pointer-events-none absolute inset-x-0 bottom-0 w-full h-14 opacity-55"
                              preserveAspectRatio="none"
                            >
                              <circle cx="155" cy="20" r="14" fill={p.accentWave} fillOpacity="0.45" />
                              <path
                                d="M0,32 Q50,6 100,28 T200,16 L200,60 L0,60 Z"
                                fill={p.accentWave}
                                fillOpacity="0.45"
                              />
                            </svg>

                            <div className="relative z-10 flex items-center justify-between">
                              <span
                                style={{ color: '#ffffff', textShadow: '0 1px 3px rgba(0,0,0,0.85)' }}
                                className="text-xs font-bold"
                              >
                                {isJa ? p.labelJa : p.labelEn}
                              </span>
                              {selected && (
                                <span
                                  style={{ backgroundColor: 'rgba(0,0,0,0.6)', color: '#ffffff' }}
                                  className="p-0.5 rounded-full"
                                >
                                  <Icon name="CheckCircle2" size={16} />
                                </span>
                              )}
                            </div>
                            <span
                              style={{ color: 'rgba(255,255,255,0.88)', textShadow: '0 1px 3px rgba(0,0,0,0.85)' }}
                              className="relative z-10 text-[10px] line-clamp-1"
                            >
                              {isJa ? p.descJa : p.descEn}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className={`pt-4 border-t ${isLight ? 'border-slate-300/70' : 'border-white/[0.08]'}`}>
                      <h3 className="text-xs font-bold">
                        {isJa ? '現行 2D ライブ壁紙コレクション' : 'Current 2D Live Wallpapers'}
                      </h3>
                      <p className="text-[11px] opacity-60 mb-3">
                        {isJa
                          ? '既存の 2D ライブ壁紙コレクションもすべてそのまま利用可能です'
                          : 'Interactive 2D silk aurora and atmospheric live wallpapers'}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {AURORA_PALETTES.map((p) => {
                        const selected = wallpaper === 'live2d' && !selectedCustomId && auroraColor === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              playSound('click');
                              setSelectedCustomId(null);
                              setWallpaper('live2d');
                              setAuroraColor(p.id);
                            }}
                            style={{ background: p.cssGradient }}
                            className={`p-3 text-left transition relative overflow-hidden h-24 flex flex-col justify-between ${
                              selected
                                ? 'border-t-2 border-t-[var(--os-accent)] ring-2 ring-[var(--os-accent)]'
                                : 'opacity-90 hover:opacity-100'
                            }`}
                          >
                            {/* Decorative ribbon wave preview */}
                            <svg
                              viewBox="0 0 200 60"
                              className="pointer-events-none absolute inset-x-0 bottom-0 w-full h-14 opacity-45"
                              preserveAspectRatio="none"
                            >
                              <path
                                d="M0,35 Q50,5 100,30 T200,18 L200,60 L0,60 Z"
                                fill={p.accentWave}
                                fillOpacity="0.45"
                              />
                            </svg>

                            <div className="relative z-10 flex items-center justify-between">
                              <span
                                style={{ color: '#ffffff', textShadow: '0 1px 3px rgba(0,0,0,0.85)' }}
                                className="text-xs font-bold"
                              >
                                {isJa ? p.labelJa : p.labelEn}
                              </span>
                              {selected && (
                                <span
                                  style={{ backgroundColor: 'rgba(0,0,0,0.6)', color: '#ffffff' }}
                                  className="p-0.5 rounded-full"
                                >
                                  <Icon name="CheckCircle2" size={16} />
                                </span>
                              )}
                            </div>
                            <span
                              style={{ color: 'rgba(255,255,255,0.88)', textShadow: '0 1px 3px rgba(0,0,0,0.85)' }}
                              className="relative z-10 text-[10px] line-clamp-1"
                            >
                              {isJa ? p.descJa : p.descEn}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* 3B. Restored Classic 2D Live Wallpapers */}
                    <div className={`pt-4 border-t space-y-3 ${isLight ? 'border-slate-300/70' : 'border-white/[0.08]'}`}>
                      <div>
                        <h3 className="text-xs font-bold">
                          {isJa ? 'クラシック 2D ライブ壁紙コレクション' : 'Restored Classic 2D Live Wallpapers'}
                        </h3>
                        <p className="text-[11px] opacity-60">
                          {isJa
                            ? '流れ星、レトロ太陽、深海、マトリックス、銀河渦、蛍の森などの復刻 2D ライブ壁紙'
                            : 'Bokeh stars, retro synthwave sunset, deep sea, matrix, galaxy vortex, and firefly forest'}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {CLASSIC_LIVE2D_PALETTES.map((p) => {
                          const selected = wallpaper === 'live2d' && !selectedCustomId && auroraColor === p.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                playSound('click');
                                setSelectedCustomId(null);
                                setWallpaper('live2d');
                                setAuroraColor(p.id);
                              }}
                              style={{ background: p.cssGradient }}
                              className={`p-3 text-left transition relative overflow-hidden h-24 flex flex-col justify-between ${
                                selected
                                  ? 'border-t-2 border-t-[var(--os-accent)] ring-2 ring-[var(--os-accent)]'
                                  : 'opacity-90 hover:opacity-100'
                              }`}
                            >
                              {/* Decorative classic orb & wave preview */}
                              <svg
                                viewBox="0 0 200 60"
                                className="pointer-events-none absolute inset-0 w-full h-full opacity-50"
                                preserveAspectRatio="none"
                              >
                                <circle cx="155" cy="22" r="16" fill={p.accentWave} fillOpacity="0.45" />
                                <circle cx="45" cy="36" r="10" fill="#ffffff" fillOpacity="0.25" />
                                <path
                                  d="M0,42 Q60,18 120,38 T200,24 L200,60 L0,60 Z"
                                  fill={p.accentWave}
                                  fillOpacity="0.35"
                                />
                              </svg>

                              <div className="relative z-10 flex items-center justify-between">
                                <span
                                  style={{ color: '#ffffff', textShadow: '0 1px 3px rgba(0,0,0,0.85)' }}
                                  className="text-xs font-bold"
                                >
                                  {isJa ? p.labelJa : p.labelEn}
                                </span>
                                {selected && (
                                  <span
                                    style={{ backgroundColor: 'rgba(0,0,0,0.6)', color: '#ffffff' }}
                                    className="p-0.5 rounded-full"
                                  >
                                    <Icon name="CheckCircle2" size={16} />
                                  </span>
                                )}
                              </div>
                              <span
                                style={{ color: 'rgba(255,255,255,0.88)', textShadow: '0 1px 3px rgba(0,0,0,0.85)' }}
                                className="relative z-10 text-[10px] line-clamp-1"
                              >
                                {isJa ? p.descJa : p.descEn}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* 3C. Restored 3D Space Black Hole & WebGL Shader Live Wallpapers */}
                    <div className={`pt-4 border-t space-y-3 ${isLight ? 'border-slate-300/70' : 'border-white/[0.08]'}`}>
                      <div>
                        <h3 className="text-xs font-bold">
                          {isJa ? '3D 宇宙ブラックホール ＆ 3D シェーダー壁紙' : '3D Space Black Hole & WebGL Shaders'}
                        </h3>
                        <p className="text-[11px] opacity-60">
                          {isJa
                            ? 'Three.js レイマーチングによる 3D ブラックホール（全5プリセット）と 3D シェーダー'
                            : 'Ray-marched 3D black hole presets and WebGL plasma shader wallpapers'}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {SPACE_3D_PRESETS.map((sp) => {
                          const selected = wallpaper === 'space' && !selectedCustomId && nebulaPreset === sp.id;
                          return (
                            <button
                              key={sp.id}
                              type="button"
                              onClick={() => {
                                playSound('click');
                                setSelectedCustomId(null);
                                setWallpaper('space');
                                setNebulaPreset(sp.id);
                              }}
                              style={{ background: sp.cssGradient }}
                              className={`p-3 text-left transition relative overflow-hidden h-24 flex flex-col justify-between ${
                                selected
                                  ? 'border-t-2 border-t-[var(--os-accent)] ring-2 ring-[var(--os-accent)]'
                                  : 'opacity-90 hover:opacity-100'
                              }`}
                            >
                              {/* Black Hole Singularity Accretion Disk Preview */}
                              <svg
                                viewBox="0 0 200 80"
                                className="pointer-events-none absolute inset-0 w-full h-full opacity-70"
                                preserveAspectRatio="xMidYMid slice"
                              >
                                <ellipse
                                  cx="145"
                                  cy="40"
                                  rx="36"
                                  ry="11"
                                  fill="none"
                                  stroke={sp.ringColor}
                                  strokeWidth="4"
                                  strokeOpacity="0.65"
                                  transform="rotate(-14 145 40)"
                                />
                                <circle cx="145" cy="40" r="12" fill="#000000" stroke={sp.ringColor} strokeWidth="2" />
                              </svg>

                              <div className="relative z-10 flex items-center justify-between">
                                <span
                                  style={{ color: '#ffffff', textShadow: '0 1px 3px rgba(0,0,0,0.85)' }}
                                  className="text-xs font-bold"
                                >
                                  {isJa ? sp.labelJa : sp.labelEn}
                                </span>
                                {selected && (
                                  <span
                                    style={{ backgroundColor: 'rgba(0,0,0,0.6)', color: '#ffffff' }}
                                    className="p-0.5 rounded-full"
                                  >
                                    <Icon name="CheckCircle2" size={16} />
                                  </span>
                                )}
                              </div>
                              <span
                                style={{ color: 'rgba(255,255,255,0.88)', textShadow: '0 1px 3px rgba(0,0,0,0.85)' }}
                                className="relative z-10 text-[10px] line-clamp-1"
                              >
                                {isJa ? sp.descJa : sp.descEn}
                              </span>
                            </button>
                          );
                        })}

                        {/* WebGL Liquid Silk 3D Shader Card */}
                        {(() => {
                          const selected = wallpaper === 'shader' && !selectedCustomId;
                          return (
                            <button
                              type="button"
                              onClick={() => {
                                playSound('click');
                                setSelectedCustomId(null);
                                setWallpaper('shader');
                              }}
                              style={{
                                background: 'linear-gradient(135deg, #090d16 0%, #311042 48%, #c2410c 100%)',
                              }}
                              className={`p-3 text-left transition relative overflow-hidden h-24 flex flex-col justify-between ${
                                selected
                                  ? 'border-t-2 border-t-[var(--os-accent)] ring-2 ring-[var(--os-accent)]'
                                  : 'opacity-90 hover:opacity-100'
                              }`}
                            >
                              <svg
                                viewBox="0 0 200 80"
                                className="pointer-events-none absolute inset-0 w-full h-full opacity-70"
                                preserveAspectRatio="xMidYMid slice"
                              >
                                <circle
                                  cx="145"
                                  cy="40"
                                  r="20"
                                  fill="none"
                                  stroke="#fb923c"
                                  strokeWidth="3"
                                  strokeOpacity="0.7"
                                />
                                <circle cx="145" cy="40" r="11" fill="#000000" stroke="#fde047" strokeWidth="1.5" />
                              </svg>

                              <div className="relative z-10 flex items-center justify-between">
                                <span
                                  style={{ color: '#ffffff', textShadow: '0 1px 3px rgba(0,0,0,0.85)' }}
                                  className="text-xs font-bold"
                                >
                                  {isJa ? '3D 液体シルクシェーダー' : '3D Liquid Silk Shader'}
                                </span>
                                {selected && (
                                  <span
                                    style={{ backgroundColor: 'rgba(0,0,0,0.6)', color: '#ffffff' }}
                                    className="p-0.5 rounded-full"
                                  >
                                    <Icon name="CheckCircle2" size={16} />
                                  </span>
                                )}
                              </div>
                              <span
                                style={{ color: 'rgba(255,255,255,0.88)', textShadow: '0 1px 3px rgba(0,0,0,0.85)' }}
                                className="relative z-10 text-[10px] line-clamp-1"
                              >
                                {isJa
                                  ? 'WebGL 相対論的プラズマ＆フォトンリングシェーダー'
                                  : 'Relativistic plasma & photon ring WebGL shader'}
                              </span>
                            </button>
                          );
                        })()}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 text-xs pt-2">
                      <CustomSlider
                        min={0.2}
                        max={3}
                        step={0.1}
                        value={auroraSpeed}
                        onChange={setAuroraSpeed}
                        label={isJa ? 'アニメーション流速' : 'Animation Speed'}
                        valueText={`${auroraSpeed.toFixed(1)}x`}
                      />
                      <CustomSlider
                        min={20}
                        max={100}
                        value={auroraIntensity}
                        onChange={setAuroraIntensity}
                        label={isJa ? 'エフェクト輝度' : 'Effect Intensity'}
                        valueText={`${auroraIntensity}%`}
                      />
                    </div>
                  </div>

                  {/* 4. Desktop Icon Size & Grid Placement */}
                  <div className={`pt-5 border-t space-y-4 ${isLight ? 'border-slate-300' : 'border-white/10'}`}>
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-xs font-bold">
                          {isJa ? 'デスクトップグリッドスナップ' : 'Desktop Grid Snap'}
                        </h3>
                        <p className="text-[11px] opacity-60">
                          {isJa
                            ? 'アイコンをグリッドに沿って自動整列します'
                            : 'Snap desktop icons neatly to an invisible grid'}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => resetDesktopIconPositions(true)}
                          className={`px-3 py-1 text-xs font-semibold transition ${
                            isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-800' : 'bg-white/10 hover:bg-white/15 text-white'
                          }`}
                        >
                          {isJa ? 'アイコン整列リセット' : 'Reset Icon Layout'}
                        </button>
                        <ToggleSwitch checked={gridSnapEnabled} onChange={setGridSnapEnabled} />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-1">
                      {(['small', 'medium', 'large'] as DesktopIconSize[]).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => {
                            playSound('click');
                            setDesktopIconSize(sz);
                          }}
                          className={`p-2.5 text-xs text-center transition ${
                            desktopIconSize === sz
                              ? 'bg-[var(--os-accent)] text-black font-bold'
                              : isLight
                              ? 'bg-slate-200/70 hover:bg-slate-300/70 text-slate-800'
                              : 'bg-white/5 hover:bg-white/10 text-white'
                          }`}
                        >
                          {isJa ? DESKTOP_ICON_SIZE_PRESETS[sz].labelJa : DESKTOP_ICON_SIZE_PRESETS[sz].label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : systemSubView === 'sound' ? (
                /* ---------------- SOUND SUB-PAGE ---------------- */
                <div className="space-y-6">
                  {renderBreadcrumbHeader('サウンド', 'Sound', () => setSystemSubView('main'))}

                  <div className="space-y-4">
                    <CustomSlider
                      min={0}
                      max={100}
                      value={volume}
                      onChange={setVolume}
                      label={isJa ? 'マスター音量' : 'Master Volume'}
                      valueText={`${volume}%`}
                    />

                    <div className={`pt-4 border-t flex items-center justify-between ${isLight ? 'border-slate-300' : 'border-white/10'}`}>
                      <div>
                        <div className="text-[13px] font-bold tracking-tight">
                          {isJa ? 'システム効果音' : 'System Sound Effects'}
                        </div>
                        <div className="text-[11px] opacity-50 mt-0.5">
                          {isJa
                            ? 'クリック音、ウィンドウ起動音、通知音を再生します'
                            : 'Play interface clicks, window transitions, and notification chimes'}
                        </div>
                      </div>
                      <ToggleSwitch checked={soundEnabled} onChange={setSoundEnabled} />
                    </div>
                  </div>
                </div>
              ) : systemSubView === 'power' ? (
                /* ---------------- POWER, PERFORMANCE & LITE MODE ---------------- */
                <div className="space-y-6">
                  {renderBreadcrumbHeader(
                    '電源・パフォーマンス（Liteモード）',
                    'Power, Performance & Lite Mode',
                    () => setSystemSubView('main')
                  )}

                  {/* Lite Mode Master Card & Local Device Profiler */}
                  <div
                    className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${
                      isLight
                        ? 'bg-white/90 border-slate-300 text-slate-900'
                        : 'bg-white/[0.04] border-white/12 text-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1 max-w-xl">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-[14px] font-bold tracking-tight">
                            {isJa ? 'Liteモード（省負荷・軽量描画）' : 'Lite Mode (Low-Overhead Rendering)'}
                          </h3>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                              liteMode
                                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-400/35'
                                : isLight
                                ? 'bg-slate-200 text-slate-700'
                                : 'bg-white/10 text-white/75'
                            }`}
                          >
                            {liteMode
                              ? isJa
                                ? '有効（Lite）'
                                : 'Active (Lite)'
                              : isJa
                              ? '通常（フル演出）'
                              : 'Standard (Full)'}
                          </span>
                        </div>
                        <p className={`text-[11.5px] leading-relaxed ${isLight ? 'text-slate-600' : 'text-white/65'}`}>
                          {isJa
                            ? 'ブラー（backdrop-filter）・WebGLシェーダー・波紋・パーティクル・多重影・歌詞演出上限を削減し、すべての機能を維持したまま動作を軽快にします。端末ごとの性能差があるため、この設定はアカウント同期せず端末ローカルに保存されます。'
                            : 'Reduces backdrop-filter blur, WebGL shaders, wave ripples, wallpaper particles, multi-layer shadows, and caps lyrics effects without removing any OS features. Stored locally per device (excluded from cloud sync since hardware differs across devices).'}
                        </p>
                      </div>
                      <ToggleSwitch
                        checked={liteMode}
                        onChange={(next) => {
                          playSound('click');
                          setLiteMode(next);
                          addNotification({
                            title: isJa ? 'Liteモード設定' : 'Lite Mode',
                            message: isJa
                              ? next
                                ? 'Liteモードを有効にしました（省負荷・機能制限なし）。'
                                : '通常モード（フル演出）に戻しました。'
                              : next
                              ? 'Lite Mode enabled (reduced GPU load, full features preserved).'
                              : 'Switched back to Standard visual mode.',
                          });
                        }}
                      />
                    </div>

                    {/* Local Device Performance Assessment Report */}
                    <div
                      className={`rounded-xl border p-3.5 space-y-3 ${
                        isLight
                          ? 'bg-slate-50 border-slate-200'
                          : 'bg-black/35 border-white/10'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold">
                              {isJa ? '端末性能のローカル判定結果' : 'Local Device Performance Assessment'}
                            </span>
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                devicePerformance.recommendLite
                                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-400/35'
                                  : devicePerformance.tier === 'unknown'
                                  ? 'bg-amber-500/20 text-amber-400 border border-amber-400/35'
                                  : 'bg-sky-500/20 text-sky-400 border border-sky-400/35'
                              }`}
                            >
                              {devicePerformance.recommendLite
                                ? isJa
                                  ? 'Liteモード推奨'
                                  : 'Lite Recommended'
                                : devicePerformance.tier === 'unknown'
                                ? isJa
                                  ? '判定不可（通常既定）'
                                  : 'Unknown (Standard Default)'
                                : devicePerformance.tier === 'moderate'
                                ? isJa
                                  ? '標準性能'
                                  : 'Moderate'
                                : isJa
                                ? '高性能'
                                : 'High Performance'}
                            </span>
                            <span className="text-[10px] font-mono opacity-65">
                              {isJa
                                ? `負荷スコア ${devicePerformance.totalScore}（推奨閾値 ${devicePerformance.thresholdForLite}+）`
                                : `Load score ${devicePerformance.totalScore} (Lite threshold ${devicePerformance.thresholdForLite}+)`}
                            </span>
                          </div>
                          <p className={`text-[11px] ${isLight ? 'text-slate-600' : 'text-white/65'}`}>
                            {isJa ? devicePerformance.summaryJa : devicePerformance.summaryEn}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            playSound('click');
                            refreshDevicePerformance();
                          }}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                            isLight
                              ? 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800'
                              : 'bg-white/5 hover:bg-white/10 border-white/15 text-white/85'
                          }`}
                        >
                          {isJa ? '再計測' : 'Re-measure'}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {devicePerformance.signals.map((sig) => (
                          <div
                            key={sig.id}
                            className={`rounded-lg border px-3 py-2 text-[11px] ${
                              isLight
                                ? 'bg-white border-slate-200'
                                : 'bg-white/[0.03] border-white/10'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold opacity-80">
                                {isJa ? sig.labelJa : sig.labelEn}
                              </span>
                              <span
                                className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                                  sig.score >= 2
                                    ? 'bg-amber-500/20 text-amber-400'
                                    : sig.score > 0
                                    ? 'bg-sky-500/15 text-sky-400'
                                    : 'opacity-50'
                                }`}
                              >
                                +{sig.score}
                              </span>
                            </div>
                            <div className="mt-0.5 font-mono text-[10.5px] opacity-90 break-all">
                              {isJa ? sig.valueJa : sig.valueEn}
                            </div>
                            {(isJa ? sig.reasonJa : sig.reasonEn) && (
                              <div className="mt-1 text-[10px] text-emerald-400/90">
                                {isJa ? sig.reasonJa : sig.reasonEn}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>

                      <p className={`text-[10.5px] ${isLight ? 'text-slate-500' : 'text-white/50'}`}>
                        {isJa
                          ? '※ 端末性能の判定はブラウザ内ローカルのみで実行され、外部サーバーへ送信されることはありません。音楽アプリの歌詞プリセット（Brick〜Ultra）は保持されたまま、Lite有効中のみ実行時に Low 上限へ自動調整されます。'
                          : '* Hardware profiling runs strictly locally in your browser and is never transmitted externally. Music lyrics presets (Brick–Ultra) are preserved and non-destructively capped to Low while Lite Mode is active.'}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-5">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-[13px] font-bold tracking-tight">
                          {isJa ? '画面スリープ・ロック起動' : 'Sleep & Lock Screen'}
                        </h3>
                        <p className="text-[11px] opacity-50 mt-0.5">
                          {isJa
                            ? 'Bing日替わり自然壁紙ロック画面（上にスライドでロック解除）を即座に起動します'
                            : 'Enter Bing daily nature lock screen immediately'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => lockSystem()}
                        className="px-3.5 py-1.5 rounded-xl bg-[var(--os-accent)] text-black text-xs font-bold shadow hover:brightness-110"
                      >
                        {isJa ? '今すぐロック' : 'Lock Now'}
                      </button>
                    </div>

                    {/* Auto-Lock Timeout Selector */}
                    <div className={`pt-4 border-t space-y-3 ${isLight ? 'border-slate-300' : 'border-white/10'}`}>
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-[13px] font-bold tracking-tight">
                            {isJa ? '画面の自動ロックまでの時間' : 'Screen Auto-Lock Timeout'}
                          </h3>
                          <p className="text-[11px] opacity-50 mt-0.5">
                            {isJa
                              ? '無操作状態が続いたときに自動でロック画面に切り替わるまでの時間を設定します（「オフ」で自動ロック無効）'
                              : 'Automatically lock screen after inactivity (choose Off to disable)'}
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-cyan-500/20 text-cyan-400 font-mono text-xs font-bold">
                          {autoLockMinutes === 0
                            ? isJa
                              ? 'オフ（無効）'
                              : 'Off'
                            : isJa
                            ? `${autoLockMinutes}分`
                            : `${autoLockMinutes} min`}
                        </span>
                      </div>

                      <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 text-xs">
                        {[
                          { m: 0, labelJa: 'オフ', labelEn: 'Off' },
                          { m: 1, labelJa: '1分', labelEn: '1m' },
                          { m: 3, labelJa: '3分', labelEn: '3m' },
                          { m: 5, labelJa: '5分', labelEn: '5m' },
                          { m: 10, labelJa: '10分', labelEn: '10m' },
                          { m: 15, labelJa: '15分', labelEn: '15m' },
                          { m: 30, labelJa: '30分', labelEn: '30m' },
                          { m: 60, labelJa: '60分', labelEn: '60m' },
                        ].map((item) => (
                          <button
                            key={item.m}
                            type="button"
                            onClick={() => {
                              playSound('click');
                              setAutoLockMinutes(item.m);
                              addNotification({
                                title: isJa ? '自動ロック設定' : 'Auto-Lock Timeout',
                                message: isJa
                                  ? item.m === 0
                                    ? '画面の自動ロックを「オフ」にしました。'
                                    : `自動ロックまでの時間を「${item.m}分」に設定しました。`
                                  : item.m === 0
                                  ? 'Screen auto-lock disabled.'
                                  : `Screen auto-lock set to ${item.m} min.`,
                              });
                            }}
                            className={`py-2.5 px-2 rounded-xl font-bold text-center transition cursor-pointer ${
                              autoLockMinutes === item.m
                                ? 'bg-[var(--os-accent)] text-black shadow-md'
                                : isLight
                                ? 'bg-slate-200/70 hover:bg-slate-300/70 text-slate-800'
                                : 'bg-white/5 hover:bg-white/10 text-white/80'
                            }`}
                          >
                            {isJa ? item.labelJa : item.labelEn}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Screen Wake Lock Settings (Step 6) */}
                    <div className={`pt-4 border-t space-y-3.5 ${isLight ? 'border-slate-300' : 'border-white/10'}`}>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-[13px] font-bold tracking-tight">
                              {isJa
                                ? 'プレイ中・動画再生中は画面を消さない（Wake Lock）'
                                : 'Keep Screen Awake During Play & Video (Wake Lock)'}
                            </h3>
                            <span
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                                wakeLockState.active
                                  ? wakeLockState.mode === 'fallback-video'
                                    ? 'bg-amber-500/20 text-amber-400 border border-amber-400/30'
                                    : 'bg-emerald-500/20 text-emerald-400 border border-emerald-400/30'
                                  : !wakeLockState.policy.enabled
                                  ? isLight
                                    ? 'bg-slate-200 text-slate-600'
                                    : 'bg-white/10 text-white/60'
                                  : !wakeLockState.secureContext || !wakeLockState.supported
                                  ? 'bg-rose-500/20 text-rose-400 border border-rose-400/30'
                                  : 'bg-cyan-500/15 text-cyan-400 border border-cyan-400/25'
                              }`}
                            >
                              {wakeLockState.active
                                ? wakeLockState.mode === 'fallback-video'
                                  ? isJa
                                    ? '保持中（無音動画フォールバック）'
                                    : 'Active (Silent Video Fallback)'
                                  : isJa
                                  ? '保持中（Screen Wake Lock）'
                                  : 'Active (Screen Wake Lock)'
                                : !wakeLockState.policy.enabled
                                ? isJa
                                  ? 'オフ'
                                  : 'Off'
                                : !wakeLockState.secureContext
                                ? isJa
                                  ? 'HTTP接続のため非対応'
                                  : 'Unavailable (Non-HTTPS)'
                                : !wakeLockState.supported
                                ? isJa
                                  ? 'ブラウザ非対応'
                                  : 'Unsupported Browser'
                                : isJa
                                ? '待機中'
                                : 'Standby'}
                            </span>
                          </div>
                          <p className="text-[11px] opacity-60 mt-1 leading-relaxed">
                            {isJa
                              ? 'ゲームプレイ中や動画視聴中・歌詞フルスクリーン表示中の画面消灯を防止します。保持中は上記の OS 自動ロックタイマーも自動で一時停止します。'
                              : 'Prevents screen sleep during gameplay, cinema playback, and fullscreen lyrics. OS auto-lock automatically pauses while held.'}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            playSound('click');
                            const nextEnabled = !wakeLockState.policy.enabled;
                            updateWakeLockPolicy({ enabled: nextEnabled });
                            addNotification({
                              title: isJa ? '画面スリープ防止' : 'Screen Wake Lock',
                              message: isJa
                                ? nextEnabled
                                  ? 'Wake Lock（スリープ防止）を有効にしました。'
                                  : 'Wake Lock（スリープ防止）を無効にしました。'
                                : nextEnabled
                                ? 'Screen Wake Lock enabled.'
                                : 'Screen Wake Lock disabled.',
                            });
                          }}
                          className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                            wakeLockState.policy.enabled
                              ? 'bg-[var(--os-accent)] text-black shadow-md'
                              : isLight
                              ? 'bg-slate-200 hover:bg-slate-300 text-slate-700'
                              : 'bg-white/10 hover:bg-white/15 text-white/75'
                          }`}
                        >
                          {wakeLockState.policy.enabled
                            ? isJa
                              ? '有効 (ON)'
                              : 'Enabled (ON)'
                            : isJa
                            ? '無効 (OFF)'
                            : 'Disabled (OFF)'}
                        </button>
                      </div>

                      {/* Environment & Runtime Status Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                        <div
                          className={`p-2.5 rounded-xl border ${
                            isLight ? 'bg-slate-100/80 border-slate-200' : 'bg-white/[0.04] border-white/10'
                          }`}
                        >
                          <div className="opacity-55 text-[10px] font-semibold">
                            {isJa ? 'セキュアコンテキスト (HTTPS)' : 'Secure Context (HTTPS)'}
                          </div>
                          <div
                            className={`font-bold mt-0.5 ${
                              wakeLockState.secureContext ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {wakeLockState.secureContext
                              ? isJa
                                ? `有効 (${wakeLockState.protocol || 'https:'})`
                                : `Secure (${wakeLockState.protocol || 'https:'})`
                              : isJa
                              ? `非対応 (${wakeLockState.protocol || 'http:'})`
                              : `Insecure (${wakeLockState.protocol || 'http:'})`}
                          </div>
                        </div>

                        <div
                          className={`p-2.5 rounded-xl border ${
                            isLight ? 'bg-slate-100/80 border-slate-200' : 'bg-white/[0.04] border-white/10'
                          }`}
                        >
                          <div className="opacity-55 text-[10px] font-semibold">
                            {isJa ? 'Screen Wake Lock API' : 'Screen Wake Lock API'}
                          </div>
                          <div
                            className={`font-bold mt-0.5 ${
                              wakeLockState.supported ? 'text-emerald-400' : 'text-amber-400'
                            }`}
                          >
                            {wakeLockState.supported
                              ? isJa
                                ? '対応ブラウザ'
                                : 'Supported'
                              : isJa
                              ? '非対応ブラウザ'
                              : 'Not Supported'}
                          </div>
                        </div>

                        <div
                          className={`p-2.5 rounded-xl border ${
                            isLight ? 'bg-slate-100/80 border-slate-200' : 'bg-white/[0.04] border-white/10'
                          }`}
                        >
                          <div className="opacity-55 text-[10px] font-semibold">
                            {isJa ? '現在の保持理由' : 'Active Hold Reasons'}
                          </div>
                          <div className="font-bold mt-0.5 truncate">
                            {wakeLockState.activeReasons.length > 0
                              ? wakeLockState.activeReasons
                                  .map((r) => formatWakeLockReasonLabel(r, isJa))
                                  .join(isJa ? '・' : ', ')
                              : isJa
                              ? 'なし（待機中）'
                              : 'None (Standby)'}
                          </div>
                        </div>
                      </div>

                      {/* Honest Diagnostic / Error Display (never swallowed) */}
                      {(!wakeLockState.secureContext || !wakeLockState.supported || wakeLockState.lastError) && (
                        <div
                          className={`p-3 rounded-xl border text-[11px] flex flex-wrap items-start justify-between gap-2 ${
                            isLight
                              ? 'bg-amber-50 border-amber-300 text-amber-900'
                              : 'bg-amber-500/10 border-amber-400/30 text-amber-200'
                          }`}
                        >
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="font-bold">
                              {!wakeLockState.secureContext
                                ? isJa
                                  ? 'HTTPS 環境が必要です（GitHub Pages では Enforce HTTPS を有効にしてください）'
                                  : 'HTTPS Required (enable Enforce HTTPS on GitHub Pages)'
                                : !wakeLockState.supported
                                ? isJa
                                  ? 'このブラウザは Screen Wake Lock API に非対応です'
                                  : 'This browser does not support the Screen Wake Lock API'
                                : isJa
                                ? 'Wake Lock 診断メッセージ'
                                : 'Wake Lock Diagnostic'}
                            </div>
                            {wakeLockState.lastError && (
                              <div className="font-mono text-[10.5px] opacity-85 break-all">
                                {wakeLockState.lastError}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              playSound('click');
                              void retryWakeLock();
                            }}
                            className={`shrink-0 px-2.5 py-1.5 rounded-lg text-[10.5px] font-bold transition cursor-pointer ${
                              isLight
                                ? 'bg-amber-200 hover:bg-amber-300 text-amber-950'
                                : 'bg-amber-400/20 hover:bg-amber-400/30 text-amber-100'
                            }`}
                          >
                            {isJa ? '再取得を試す' : 'Retry'}
                          </button>
                        </div>
                      )}

                      {/* Per-Target Toggles */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {[
                          {
                            key: 'game' as const,
                            titleJa: 'ゲームプレイ画面',
                            titleEn: 'Game Play Screen',
                            descJa: 'Glassium Game Hub（HTML5 / iframe / Flash・Ruffle）',
                            descEn: 'Glassium Game Hub (HTML5 / iframe / Flash & Ruffle)',
                            active: wakeLockState.policy.game,
                          },
                          {
                            key: 'video' as const,
                            titleJa: '動画シネマ再生',
                            titleEn: 'Cinema Video Playback',
                            descJa: 'Entertainment の動画再生画面を開いている間',
                            descEn: 'While Entertainment cinema player is open',
                            active: wakeLockState.policy.video,
                          },
                          {
                            key: 'musicLyrics' as const,
                            titleJa: '音楽フルスクリーン歌詞',
                            titleEn: 'Music Fullscreen Lyrics',
                            descJa: '歌詞全画面オーバーレイ表示中（既定ON）',
                            descEn: 'While fullscreen lyrics overlay is open (default ON)',
                            active: wakeLockState.policy.musicLyrics,
                          },
                          {
                            key: 'musicAudioOnly' as const,
                            titleJa: '音楽再生のみ（歌詞画面外）',
                            titleEn: 'Music Audio-Only Playback',
                            descJa: '音声のみ再生中も画面を消さない（省電力のため既定OFF）',
                            descEn: 'Keep awake during audio-only playback (default OFF)',
                            active: wakeLockState.policy.musicAudioOnly,
                          },
                        ].map((item) => (
                          <button
                            key={item.key}
                            type="button"
                            disabled={!wakeLockState.policy.enabled}
                            onClick={() => {
                              playSound('click');
                              updateWakeLockPolicy({ [item.key]: !item.active });
                            }}
                            className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-left transition ${
                              !wakeLockState.policy.enabled
                                ? 'opacity-45 cursor-not-allowed'
                                : 'cursor-pointer'
                            } ${
                              item.active && wakeLockState.policy.enabled
                                ? isLight
                                  ? 'bg-cyan-50 border-cyan-400/50 text-slate-900'
                                  : 'bg-cyan-500/12 border-cyan-400/35 text-white'
                                : isLight
                                ? 'bg-slate-100/70 border-slate-200 text-slate-700 hover:bg-slate-200/70'
                                : 'bg-white/[0.03] border-white/10 text-white/75 hover:bg-white/[0.07]'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-[11.5px] font-bold truncate">
                                {isJa ? item.titleJa : item.titleEn}
                              </div>
                              <div className="text-[10px] opacity-60 leading-snug mt-0.5">
                                {isJa ? item.descJa : item.descEn}
                              </div>
                            </div>
                            <span
                              className={`shrink-0 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                item.active && wakeLockState.policy.enabled
                                  ? 'bg-cyan-500 text-black'
                                  : isLight
                                  ? 'bg-slate-300/80 text-slate-600'
                                  : 'bg-white/10 text-white/55'
                              }`}
                            >
                              {item.active ? 'ON' : 'OFF'}
                            </span>
                          </button>
                        ))}
                      </div>

                      {/* Manual Hold + Opt-In Silent Video Fallback */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div
                          className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                            isLight ? 'bg-slate-100/70 border-slate-200' : 'bg-white/[0.03] border-white/10'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-[11.5px] font-bold">
                              {isJa ? '手動で常時スリープ防止' : 'Manual Screen Wake Hold'}
                            </div>
                            <div className="text-[10px] opacity-60 mt-0.5">
                              {isJa
                                ? 'アプリに関係なく今すぐ画面を常時オンに保持します'
                                : 'Keep screen awake right now regardless of active app'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              playSound('click');
                              setWakeLockManualHold(!wakeLockState.manualHold);
                            }}
                            className={`shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                              wakeLockState.manualHold
                                ? 'bg-amber-500 text-black shadow-sm'
                                : isLight
                                ? 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                                : 'bg-white/10 hover:bg-white/15 text-white'
                            }`}
                          >
                            {wakeLockState.manualHold
                              ? isJa
                                ? '保持中'
                                : 'Active'
                              : isJa
                              ? '開始'
                              : 'Hold'}
                          </button>
                        </div>

                        <div
                          className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                            wakeLockState.policy.enableSilentVideoFallback
                              ? isLight
                                ? 'bg-amber-50 border-amber-300'
                                : 'bg-amber-500/10 border-amber-400/35'
                              : isLight
                              ? 'bg-slate-100/70 border-slate-200'
                              : 'bg-white/[0.03] border-white/10'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-[11.5px] font-bold">
                              {isJa ? '無音動画フォールバック（既定OFF）' : 'Silent Video Fallback (Default OFF)'}
                            </div>
                            <div className="text-[10px] opacity-70 mt-0.5 leading-snug">
                              {isJa
                                ? '非対応ブラウザ向けの任意機能。バッテリー消費が増え、自動再生ポリシーにより画面操作が必要になる場合があります。'
                                : 'Opt-in for unsupported browsers. Increases battery usage and may require user interaction due to autoplay policy.'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              playSound('click');
                              updateWakeLockPolicy({
                                enableSilentVideoFallback: !wakeLockState.policy.enableSilentVideoFallback,
                              });
                            }}
                            className={`shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                              wakeLockState.policy.enableSilentVideoFallback
                                ? 'bg-amber-500 text-black shadow-sm'
                                : isLight
                                ? 'bg-slate-200 hover:bg-slate-300 text-slate-700'
                                : 'bg-white/10 hover:bg-white/15 text-white/75'
                            }`}
                          >
                            {wakeLockState.policy.enableSilentVideoFallback ? 'ON' : 'OFF'}
                          </button>
                        </div>
                      </div>

                      {/* Option C: Max Continuous Hold Cap (Battery Protection) */}
                      <div
                        className={`p-3 rounded-xl border space-y-2.5 ${
                          isLight ? 'bg-slate-100/70 border-slate-200' : 'bg-white/[0.03] border-white/10'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[11.5px] font-bold">
                              {isJa ? '連続保持の上限（バッテリー保護）' : 'Max Continuous Hold Limit (Battery Protection)'}
                            </div>
                            <div className="text-[10px] opacity-65 mt-0.5 leading-snug">
                              {isJa
                                ? 'ゲーム画面や動画画面を開いたまま長時間放置した際に、指定時間で自動的に Wake Lock を解除します。'
                                : 'Automatically releases Wake Lock after the chosen continuous duration to protect battery life.'}
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded-lg bg-cyan-500/15 text-cyan-400 font-mono text-[10.5px] font-bold shrink-0">
                            {wakeLockState.policy.maxHoldMinutes === 0
                              ? isJa
                                ? '無制限'
                                : 'Unlimited'
                              : isJa
                              ? `${wakeLockState.policy.maxHoldMinutes}分`
                              : `${wakeLockState.policy.maxHoldMinutes} min`}
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-2 text-[11px]">
                          {(
                            [
                              { m: 0 as WakeLockMaxHoldMinutes, labelJa: '無制限', labelEn: 'Unlimited' },
                              { m: 30 as WakeLockMaxHoldMinutes, labelJa: '30分', labelEn: '30m' },
                              { m: 60 as WakeLockMaxHoldMinutes, labelJa: '60分', labelEn: '60m' },
                              { m: 120 as WakeLockMaxHoldMinutes, labelJa: '120分', labelEn: '120m' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.m}
                              type="button"
                              disabled={!wakeLockState.policy.enabled}
                              onClick={() => {
                                playSound('click');
                                updateWakeLockPolicy({ maxHoldMinutes: opt.m });
                                addNotification({
                                  title: isJa ? '画面スリープ防止' : 'Screen Wake Lock',
                                  message: isJa
                                    ? opt.m === 0
                                      ? 'Wake Lock の連続保持上限を「無制限」に設定しました。'
                                      : `Wake Lock の連続保持上限を「${opt.m}分」に設定しました。`
                                    : opt.m === 0
                                    ? 'Wake Lock continuous hold limit set to Unlimited.'
                                    : `Wake Lock continuous hold limit set to ${opt.m} min.`,
                                });
                              }}
                              className={`py-2 px-2 rounded-xl font-bold text-center transition ${
                                !wakeLockState.policy.enabled
                                  ? 'opacity-45 cursor-not-allowed'
                                  : 'cursor-pointer'
                              } ${
                                wakeLockState.policy.maxHoldMinutes === opt.m
                                  ? 'bg-[var(--os-accent)] text-black shadow-sm'
                                  : isLight
                                  ? 'bg-slate-200/80 hover:bg-slate-300/80 text-slate-800'
                                  : 'bg-white/5 hover:bg-white/10 text-white/80'
                              }`}
                            >
                              {isJa ? opt.labelJa : opt.labelEn}
                            </button>
                          ))}
                        </div>
                        {wakeLockState.capReached && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10.5px] text-amber-400 font-semibold">
                            <span>
                              {isJa
                                ? `連続保持上限（${wakeLockState.policy.maxHoldMinutes}分）に達したため自動解除されました。`
                                : `Auto-released after reaching the ${wakeLockState.policy.maxHoldMinutes}-minute continuous hold limit.`}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                playSound('click');
                                void retryWakeLock();
                              }}
                              className="px-2.5 py-1 rounded-lg bg-amber-500 text-black font-bold cursor-pointer"
                            >
                              {isJa ? '延長して再保持' : 'Extend & Resume'}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 pt-2">
                      <div>
                        <label className="block text-xs font-semibold mb-1">
                          {isJa ? 'ロック画面スタイル' : 'Lock Screen Style'}
                        </label>
                        <select
                          value={lockScreenStyle}
                          onChange={(e) => setLockScreenStyle(e.target.value as LockScreenStyle)}
                          className={`w-full text-xs p-2.5 rounded-xl border outline-none ${
                            isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                          }`}
                        >
                          <option value="hyperos3">{isJa ? 'Glassium 深度時計' : 'GlassiumOS 6 Depth'}</option>
                          <option value="windows-hello">Windows Hello</option>
                          <option value="miuix">{isJa ? 'ミニマルクリーン' : 'Minimal Clean'}</option>
                          <option value="cosmic-liquid">{isJa ? 'アンビエントガラス' : 'Ambient Glass'}</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold mb-1">
                          {isJa ? 'スリープ時計スタイル' : 'Sleep Clock Style'}
                        </label>
                        <select
                          value={sleepClockStyle}
                          onChange={(e) => setSleepClockStyle(e.target.value as SleepClockStyle)}
                          className={`w-full text-xs p-2.5 rounded-xl border outline-none ${
                            isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                          }`}
                        >
                          <option value="depth">{isJa ? '3D 深度時計' : '3D Depth Clock'}</option>
                          <option value="analog">{isJa ? 'アナログ時計' : 'Analog Clock'}</option>
                          <option value="minimal">{isJa ? 'ミニマルライン' : 'Minimal Line'}</option>
                          <option value="vertical">{isJa ? '縦型時計' : 'Vertical Clock'}</option>
                          <option value="cyber">{isJa ? 'サイバーHUD' : 'Cyber HUD'}</option>
                        </select>
                      </div>
                    </div>

                    <div className={`pt-4 border-t space-y-3 ${isLight ? 'border-slate-300' : 'border-white/10'}`}>
                      <div className="flex items-center justify-between">
                        <div>
                          <label className="block text-xs font-semibold">
                            {isJa ? 'ロック画面の壁紙モード' : 'Lock Screen Wallpaper Mode'}
                          </label>
                          <p className="text-[11px] opacity-55">
                            {isJa
                              ? 'ロック画面の背景を Bing 日替わり自然壁紙・デスクトップ同期・プリセット・カスタム画像から選択します'
                              : 'Choose Bing Daily Nature, Desktop Sync, Preset, or Custom Image for Lock Screen'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSystemSubView('display')}
                          className="text-[11px] font-bold text-cyan-400 hover:underline cursor-pointer"
                        >
                          {isJa ? '詳細なロック画面壁紙設定を開く →' : 'Open Lock Screen Wallpaper Settings →'}
                        </button>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                        {(
                          [
                            { id: 'bing' as LockWallpaperMode, labelJa: '🏞️ Bing 自然', labelEn: '🏞️ Bing Nature' },
                            { id: 'sync-desktop' as LockWallpaperMode, labelJa: '🖥️ デスクトップ同期', labelEn: '🖥️ Sync Desktop' },
                            { id: 'preset' as LockWallpaperMode, labelJa: '🎨 プリセット', labelEn: '🎨 Preset' },
                            { id: 'depth' as LockWallpaperMode, labelJa: '🏔️ 3D 深度山岳', labelEn: '🏔️ 3D Depth' },
                            { id: 'custom' as LockWallpaperMode, labelJa: '🖼️ カスタム画像', labelEn: '🖼️ Custom' },
                          ] as const
                        ).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              playSound('click');
                              updateLockWallpaper({ mode: m.id });
                            }}
                            className={`p-2.5 rounded-xl text-center font-bold transition cursor-pointer ${
                              lockWallCfg.mode === m.id
                                ? 'bg-[var(--os-accent)] text-black shadow-md'
                                : isLight
                                ? 'bg-slate-200/70 hover:bg-slate-300/70'
                                : 'bg-white/5 hover:bg-white/10'
                            }`}
                          >
                            {isJa ? m.labelJa : m.labelEn}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className={`pt-4 border-t ${isLight ? 'border-slate-300' : 'border-white/10'}`}>
                      <label className="block text-xs font-semibold mb-2">
                        {isJa ? 'スリープ背景テーマ' : 'Sleep Background'}
                      </label>
                      <div className="grid grid-cols-3 gap-2 text-xs">
                        {(
                          [
                            { id: 'aurora' as SleepBackground, labelJa: 'オーロラ', labelEn: 'Aurora' },
                            { id: 'void' as SleepBackground, labelJa: 'ヴォイド', labelEn: 'Void' },
                            { id: 'matrix' as SleepBackground, labelJa: 'マトリックス', labelEn: 'Matrix' },
                            { id: 'galaxy' as SleepBackground, labelJa: 'ギャラクシー', labelEn: 'Galaxy' },
                            { id: 'retro' as SleepBackground, labelJa: 'レトロ', labelEn: 'Retro' },
                            { id: 'wallpaper' as SleepBackground, labelJa: '壁紙連動', labelEn: 'Wallpaper' },
                          ] as const
                        ).map((bg) => (
                          <button
                            key={bg.id}
                            type="button"
                            onClick={() => setSleepBackground(bg.id)}
                            className={`p-2.5 rounded-xl text-center transition ${
                              sleepBackground === bg.id
                                ? 'bg-[var(--os-accent)] text-black font-bold'
                                : isLight
                                ? 'bg-slate-200/70 hover:bg-slate-300/70'
                                : 'bg-white/5 hover:bg-white/10'
                            }`}
                          >
                            {isJa ? bg.labelJa : bg.labelEn}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className={`pt-4 border-t ${isLight ? 'border-slate-300' : 'border-white/10'}`}>
                      <label className="block text-xs font-semibold mb-2">
                        {isJa ? '時計の配置場所' : 'Clock Position'}
                      </label>
                      <div className="grid grid-cols-3 gap-2 text-xs">
                        {(
                          [
                            { id: 'top' as ClockPosition, labelJa: '上', labelEn: 'Top' },
                            { id: 'center' as ClockPosition, labelJa: '中央', labelEn: 'Center' },
                            { id: 'bottom' as ClockPosition, labelJa: '下', labelEn: 'Bottom' },
                          ] as const
                        ).map((pos) => (
                          <button
                            key={pos.id}
                            type="button"
                            onClick={() => setClockPosition(pos.id)}
                            className={`p-2.5 rounded-xl text-center font-mono transition ${
                              clockPosition === pos.id
                                ? 'bg-[var(--os-accent)] text-black font-bold'
                                : isLight
                                ? 'bg-slate-200/70 hover:bg-slate-300/70'
                                : 'bg-white/5 hover:bg-white/10'
                            }`}
                          >
                            {isJa ? pos.labelJa : pos.labelEn}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ) : systemSubView === 'multitasking' ? (
                /* ---------------- MULTITASKING & TASKBAR ---------------- */
                <div className="space-y-6">
                  {renderBreadcrumbHeader('マルチタスクとタスクバー', 'Multitasking & Taskbar', () => setSystemSubView('main'))}

                  <div className="space-y-5">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-[13px] font-bold tracking-tight">
                          {isJa ? 'ウィンドウ左右スナップ整列' : 'Split-Screen Window Snap'}
                        </h3>
                        <p className="text-[11px] opacity-50 mt-0.5">
                          {isJa
                            ? '開いているウィンドウを画面の左右に均等配置します'
                            : 'Tile open desktop windows side by side automatically'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          playSound('click');
                          snapAllWindows5050();
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-[var(--os-accent)] text-black text-xs font-bold shadow hover:brightness-110"
                      >
                        {isJa ? 'ウィンドウ整列' : 'Snap Windows'}
                      </button>
                    </div>

                    <div className={`pt-4 border-t flex items-center justify-between ${isLight ? 'border-slate-300' : 'border-white/10'}`}>
                      <div>
                        <h3 className="text-[13px] font-bold tracking-tight">
                          {isJa ? 'タスクバーのアイコン配置' : 'Taskbar Alignment'}
                        </h3>
                        <p className="text-[11px] opacity-50 mt-0.5">
                          {isJa ? '中央揃えまたは左揃えを切り替えます' : 'Choose centered or left-aligned taskbar icons'}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setTaskbarAlign('center')}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                            taskbarAlign === 'center'
                              ? 'bg-[var(--os-accent)] text-black font-bold'
                              : isLight
                              ? 'bg-slate-200 text-slate-800'
                              : 'bg-white/10 text-white'
                          }`}
                        >
                          {isJa ? '中央揃え' : 'Center'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setTaskbarAlign('left')}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                            taskbarAlign === 'left'
                              ? 'bg-[var(--os-accent)] text-black font-bold'
                              : isLight
                              ? 'bg-slate-200 text-slate-800'
                              : 'bg-white/10 text-white'
                          }`}
                        >
                          {isJa ? '左揃え' : 'Left'}
                        </button>
                      </div>
                    </div>

                    <div className={`pt-4 border-t flex items-center justify-between ${isLight ? 'border-slate-300' : 'border-white/10'}`}>
                      <div>
                        <h3 className="text-[13px] font-bold tracking-tight">
                          {isJa ? 'タスクバーを自動的に隠す' : 'Automatically Hide Taskbar'}
                        </h3>
                        <p className="text-[11px] opacity-50 mt-0.5">
                          {isJa
                            ? '通常時もタスクバーを自動非表示にします（オフでも最大化時は全画面表示のため自動退避します）'
                            : 'Auto-hide the taskbar even on normal desktops (maximized windows always auto-retract the bar for fullscreen)'}
                        </p>
                      </div>
                      <ToggleSwitch checked={autoHideTaskbar} onChange={setAutoHideTaskbar} />
                    </div>

                    {/* Next-Gen Taskbar 4-Edge & Smart Hide Controls */}
                    <div className="pt-4 border-t border-white/10 space-y-2.5">
                      <div>
                        <div className="text-[13px] font-bold">
                          {isJa ? '次世代タスクバー配置・Smart Hide' : 'Next-Gen Taskbar Placement & Smart Hide'}
                        </div>
                        <p className="text-[11px] opacity-55 mt-0.5">
                          {isJa
                            ? '上下左右の4辺配置と、ウィンドウが重なった際だけ隠れるSmart Hideを設定できます'
                            : 'Place the taskbar on any screen edge and enable Smart Hide on window overlap'}
                        </p>
                      </div>
                      {renderNextGenBarControls()}
                    </div>
                  </div>
                </div>
              ) : systemSubView === 'language' ? (
                /* ---------------- LANGUAGE & REGION ---------------- */
                <div className="space-y-6">
                  {renderBreadcrumbHeader('言語と地域', 'Language & Region', () => setSystemSubView('main'))}

                  <div className="space-y-5">
                    <div>
                      <h3 className="text-[13px] font-bold tracking-tight mb-1">
                        {isJa ? 'システムの表示言語' : 'System Display Language'}
                      </h3>
                      <p className="text-[11px] opacity-50 mb-4">
                        {isJa
                          ? '選択した言語ルールに沿ってシステム全体の表記を統一します'
                          : 'Unify all interface labels and descriptions in your preferred language'}
                      </p>

                      <div className={`${cardSurfaceClass} divide-y ${dividerClass}`}>
                        <button
                          type="button"
                          onClick={() => {
                            playSound('click');
                            setLanguage('ja');
                            addNotification({ title: '言語設定', message: 'システム言語を日本語に設定しました。' });
                          }}
                          className={`w-full py-4 px-4 text-left flex items-center justify-between transition ${rowHoverClass}`}
                        >
                          <div>
                            <div className={`text-[13px] font-bold tracking-tight ${language === 'ja' ? 'text-[var(--os-accent)]' : ''}`}>
                              日本語
                            </div>
                            <div className="text-[11px] opacity-50 mt-0.5">システム全体の表記を日本語に統一します</div>
                          </div>
                          {language === 'ja' && <Icon name="CheckCircle2" size={18} className="text-[var(--os-accent)] shrink-0" />}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            playSound('click');
                            setLanguage('en');
                            addNotification({ title: 'Language Changed', message: 'System language set to English.' });
                          }}
                          className={`w-full py-4 px-4 text-left flex items-center justify-between transition ${rowHoverClass}`}
                        >
                          <div>
                            <div className={`text-[13px] font-bold tracking-tight ${language === 'en' ? 'text-[var(--os-accent)]' : ''}`}>
                              English
                            </div>
                            <div className="text-[11px] opacity-50 mt-0.5">Unify all system labels in English</div>
                          </div>
                          {language === 'en' && <Icon name="CheckCircle2" size={18} className="text-[var(--os-accent)] shrink-0" />}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                /* ---------------- AI ASSISTANT SETTINGS ---------------- */
                <div className="space-y-6">
                  {renderBreadcrumbHeader('AI アシスタント', 'AI Assistant', () => setSystemSubView('main'))}

                  <div className={`${cardSurfaceClass} divide-y ${dividerClass} px-4`}>
                    <div className="py-4 flex items-center justify-between">
                      <div>
                        <div className="text-[13px] font-bold tracking-tight">
                          {isJa ? 'OS操作の自動実行' : 'Auto-Execute OS Actions'}
                        </div>
                        <div className="text-[11px] opacity-50 mt-0.5">
                          {isJa
                            ? 'AIへの自然言語指示を即座にシステム設定やアプリ起動へ反映します'
                            : 'Automatically execute system changes and app launches from natural language'}
                        </div>
                      </div>
                      <ToggleSwitch checked={aiAutoExecute} onChange={setAiAutoExecute} />
                    </div>

                    <div className="py-4 flex items-center justify-between">
                      <div>
                        <div className="text-[13px] font-bold tracking-tight">
                          {isJa ? '応答スタイル' : 'Response Style'}
                        </div>
                        <div className="text-[11px] opacity-50 mt-0.5">
                          {isJa ? 'AIアシスタントおよび文章作成支援の回答トーン' : 'Tone and detail level for AI responses'}
                        </div>
                      </div>
                      <div className="flex gap-2">
                        {(
                          [
                            { id: 'concise', labelJa: '簡潔', labelEn: 'Concise' },
                            { id: 'balanced', labelJa: '標準', labelEn: 'Balanced' },
                            { id: 'detailed', labelJa: '詳細', labelEn: 'Detailed' },
                          ] as const
                        ).map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => setAiResponseStyle(st.id)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                              aiResponseStyle === st.id
                                ? 'bg-[var(--os-accent)] text-black font-bold'
                                : isLight
                                ? 'bg-slate-200 text-slate-800'
                                : 'bg-white/10 text-white'
                            }`}
                          >
                            {isJa ? st.labelJa : st.labelEn}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="py-4 flex items-center justify-between">
                      <div>
                        <div className="text-[13px] font-bold tracking-tight">
                          {isJa ? 'AI エンジン接続診断' : 'AI Engine Diagnostics'}
                        </div>
                        <div className="text-[11px] opacity-50 mt-0.5">
                          {isJa
                            ? '推論エンドポイントの稼働状態を確認します'
                            : 'Verify server-side AI endpoint connectivity'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleTestAIConnection}
                          className="px-3.5 py-1.5 rounded-xl bg-[var(--os-accent)] text-black text-xs font-bold shadow hover:brightness-110"
                        >
                          {isJa ? '接続テスト' : 'Test Connection'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openApp('ai')}
                          className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold ${
                            isLight ? 'bg-slate-200 text-slate-800' : 'bg-white/10 text-white'
                          }`}
                        >
                          {isJa ? '開く' : 'Open AI'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* GlassiumOS 6.0 9-Tier AI Fallback Chain + BYOK + OpenRouter Dual-Mode Settings */}
                  <div className={`${cardSurfaceClass} p-4 space-y-4 border border-cyan-400/25`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[13px] font-bold tracking-tight">
                          {isJa
                            ? 'Hybrid AI エンジン（9段フォールバックチェーン ＋ BYOK / OpenRouter 両対応）'
                            : 'Hybrid AI Engine (9-Tier Fallback Chain + BYOK / OpenRouter)'}
                        </div>
                        <div className="text-[11px] opacity-65 mt-0.5">
                          {isJa
                            ? 'APIキー未設定でも複数の無料経路を自動試行します。各経路の有効/無効と優先順位をここで変更できます'
                            : 'Automatically cascades across free & personal routes even without API keys. Toggle and reorder tiers below.'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            resetAISessionHealth();
                            addNotification({
                              title: isJa ? 'AI ヘルスキャッシュ' : 'AI Health Cache',
                              message: isJa ? 'スキップ状態をリセットしました。' : 'Reset session health cache.',
                            });
                          }}
                          className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer ${
                            isLight ? 'bg-slate-200 text-slate-800' : 'bg-white/10 hover:bg-white/15'
                          }`}
                        >
                          {isJa ? '診断リセット' : 'Reset Health'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            saveAIProviderConfig(aiProviderCfg);
                            setAiConfigSaved(true);
                            window.setTimeout(() => setAiConfigSaved(false), 2000);
                          }}
                          className="px-3.5 py-1.5 rounded-xl bg-[var(--os-accent)] text-black text-xs font-bold shadow hover:brightness-110 cursor-pointer"
                        >
                          {aiConfigSaved
                            ? isJa
                              ? '保存済み'
                              : 'Saved'
                            : isJa
                            ? '設定を保存'
                            : 'Save Config'}
                        </button>
                      </div>
                    </div>

                    {/* Active Mode Shortcut */}
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold opacity-70">
                        {isJa ? '既定の動作モード' : 'Default Mode'}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            { id: 'auto', ja: '自動フォールバック（推奨）', en: 'Auto Fallback (Recommended)' },
                            { id: 'openrouter', ja: 'OpenRouter (BYOK)', en: 'OpenRouter (BYOK)' },
                            { id: 'gemini', ja: 'Gemini (BYOK)', en: 'Gemini (BYOK)' },
                            { id: 'groq', ja: 'Groq (BYOK)', en: 'Groq (BYOK)' },
                            { id: 'puter', ja: 'Puter.js 無料AI', en: 'Puter.js Free AI' },
                            { id: 'backend', ja: 'OS バックエンド', en: 'OS Backend' },
                          ] as Array<{ id: AIProviderMode; ja: string; en: string }>
                        ).map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              const next = { ...aiProviderCfg, provider: p.id };
                              setAiProviderCfg(next);
                              saveAIProviderConfig(next);
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                              aiProviderCfg.provider === p.id
                                ? 'bg-[var(--os-accent)] text-black'
                                : 'bg-white/10 hover:bg-white/15'
                            }`}
                          >
                            {isJa ? p.ja : p.en}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* BYOK Keys + Models */}
                    <div className="space-y-2.5 pt-2 border-t border-white/10">
                      <div className="text-[11px] font-bold opacity-75">
                        {isJa ? 'マイAPIキー（BYOK — 段0）' : 'Personal API Keys (BYOK — Tier 0)'}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold opacity-65">Gemini API Key</label>
                          <input
                            type="password"
                            value={aiProviderCfg.geminiKey}
                            onChange={(e) => setAiProviderCfg({ ...aiProviderCfg, geminiKey: e.target.value })}
                            placeholder="AIza..."
                            className="w-full os-glass-input rounded-xl px-2.5 py-1.5 text-xs font-mono outline-none"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold opacity-65">Groq API Key</label>
                          <input
                            type="password"
                            value={aiProviderCfg.groqKey}
                            onChange={(e) => setAiProviderCfg({ ...aiProviderCfg, groqKey: e.target.value })}
                            placeholder="gsk_..."
                            className="w-full os-glass-input rounded-xl px-2.5 py-1.5 text-xs font-mono outline-none"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold opacity-65">OpenRouter API Key (BYOK)</label>
                          <input
                            type="password"
                            value={aiProviderCfg.openrouterKey}
                            onChange={(e) => setAiProviderCfg({ ...aiProviderCfg, openrouterKey: e.target.value })}
                            placeholder="sk-or-..."
                            className="w-full os-glass-input rounded-xl px-2.5 py-1.5 text-xs font-mono outline-none"
                          />
                        </div>
                      </div>

                      {/* Plaintext localStorage Warning for BYOK */}
                      <div
                        className={`p-2.5 rounded-xl text-[10.5px] leading-relaxed border ${
                          isLight
                            ? 'bg-amber-50 border-amber-300 text-amber-950'
                            : 'bg-amber-500/10 border-amber-400/25 text-amber-200'
                        }`}
                      >
                        {isJa
                          ? '※ BYOK キー（旧 gemini_api_key / glassium_ai_key から自動移行されたキーを含む）は現在ブラウザの localStorage に平文保存されます。共有PC・学校端末等ではキーを入力しないでください。'
                          : 'Note: BYOK keys (including migrated legacy keys) are currently stored in plaintext in browser localStorage. Do not enter personal keys on shared devices.'}
                      </div>

                      {/* OpenRouter Configurable Model ID (BYOK supports all models w/ billing warning; Backend Shared strictly :free only) */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold opacity-70">
                            {isJa ? 'OpenRouter モデルID（BYOK用・全モデル可）' : 'OpenRouter Model ID (BYOK — All Models)'}
                          </label>
                          <input
                            type="text"
                            value={aiProviderCfg.openrouterModel}
                            onChange={(e) => setAiProviderCfg({ ...aiProviderCfg, openrouterModel: e.target.value })}
                            placeholder="openrouter/free or anthropic/claude-..."
                            className="w-full os-glass-input rounded-xl px-2.5 py-1.5 text-xs font-mono outline-none"
                          />
                          {aiProviderCfg.openrouterModel.trim() &&
                            !isStrictOpenRouterFreeModel(aiProviderCfg.openrouterModel) && (
                              <p
                                className={`text-[10px] leading-snug ${
                                  isLight ? 'text-amber-800' : 'text-amber-300'
                                }`}
                              >
                                {isJa
                                  ? '課金警告: :free 以外のモデルです。BYOKキー送信時に OpenRouter 残高へ課金されます。'
                                  : 'Billing warning: Non-:free model will charge your personal OpenRouter credits.'}
                              </p>
                            )}
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold opacity-70">
                            {isJa ? 'OpenRouter :free モデルID（バックエンド共有用）' : 'OpenRouter :free Model ID (Backend Shared)'}
                          </label>
                          <input
                            type="text"
                            value={aiProviderCfg.openrouterBackendModel}
                            onChange={(e) =>
                              setAiProviderCfg({ ...aiProviderCfg, openrouterBackendModel: e.target.value })
                            }
                            placeholder="openrouter/free"
                            className="w-full os-glass-input rounded-xl px-2.5 py-1.5 text-xs font-mono outline-none"
                          />
                          {aiProviderCfg.openrouterBackendModel.trim() &&
                            !isStrictOpenRouterFreeModel(aiProviderCfg.openrouterBackendModel) && (
                              <div className="flex items-center justify-between gap-2 text-[10px] text-rose-400">
                                <span>
                                  {isJa
                                    ? '共有キー経路は :free または openrouter/free のみ許可（送信時自動ブロック）'
                                    : 'Shared key route allows :free / openrouter/free only (blocked on send)'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = { ...aiProviderCfg, openrouterBackendModel: 'openrouter/free' };
                                    setAiProviderCfg(next);
                                    saveAIProviderConfig(next);
                                  }}
                                  className="underline font-semibold shrink-0 cursor-pointer"
                                >
                                  {isJa ? '戻す' : 'Reset'}
                                </button>
                              </div>
                            )}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {OPENROUTER_FREE_MODEL_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => {
                              const next = {
                                ...aiProviderCfg,
                                openrouterModel: preset,
                                openrouterBackendModel: preset,
                              };
                              setAiProviderCfg(next);
                              saveAIProviderConfig(next);
                            }}
                            className="px-2 py-0.5 rounded-lg text-[10px] font-mono bg-white/10 hover:bg-white/20 cursor-pointer"
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 9-Tier Reorderable & Toggleable Fallback Chain */}
                    <div className="space-y-2 pt-2 border-t border-white/10">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-[11px] font-bold opacity-80">
                          {isJa ? 'フォールバックチェーンの優先順位と有効/無効' : 'Fallback Chain Priority & Toggles'}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const next: AIProviderConfig = {
                              ...aiProviderCfg,
                              tierOrder: [...DEFAULT_TIER_ORDER],
                              enabledTiers: { ...DEFAULT_ENABLED_TIERS },
                              enablePuterFallback: true,
                            };
                            setAiProviderCfg(next);
                            saveAIProviderConfig(next);
                          }}
                          className="text-[10.5px] underline opacity-75 hover:opacity-100 cursor-pointer"
                        >
                          {isJa ? '既定順に戻す' : 'Reset Default Order'}
                        </button>
                      </div>

                      <div className="space-y-1.5">
                        {aiProviderCfg.tierOrder.map((tierId: AITierId, idx: number) => {
                          const meta = AI_TIER_METADATA[tierId];
                          const enabled = aiProviderCfg.enabledTiers[tierId] !== false;
                          const moveTier = (dir: -1 | 1) => {
                            const targetIdx = idx + dir;
                            if (targetIdx < 0 || targetIdx >= aiProviderCfg.tierOrder.length) return;
                            const nextOrder = [...aiProviderCfg.tierOrder];
                            const tmp = nextOrder[idx];
                            nextOrder[idx] = nextOrder[targetIdx];
                            nextOrder[targetIdx] = tmp;
                            const next = { ...aiProviderCfg, tierOrder: nextOrder };
                            setAiProviderCfg(next);
                            saveAIProviderConfig(next);
                          };
                          return (
                            <div
                              key={tierId}
                              className={`p-2.5 rounded-xl border flex items-start justify-between gap-2.5 ${
                                enabled
                                  ? isLight
                                    ? 'bg-white/80 border-slate-200'
                                    : 'bg-black/25 border-white/10'
                                  : 'opacity-50 border-white/5 bg-black/15'
                              }`}
                            >
                              <div className="flex items-start gap-2 min-w-0">
                                <span className="text-[10px] font-mono opacity-60 mt-0.5 w-4 shrink-0">
                                  {idx + 1}.
                                </span>
                                <div className="min-w-0">
                                  <div className="text-xs font-bold flex flex-wrap items-center gap-1.5">
                                    <span>{isJa ? meta.nameJa : meta.nameEn}</span>
                                    <span className="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-white/10 opacity-75">
                                      {meta.directFromBrowser
                                        ? isJa
                                          ? 'フロント直接'
                                          : 'Direct'
                                        : isJa
                                        ? 'バックエンド経由'
                                        : 'Backend'}
                                    </span>
                                  </div>
                                  <div className="text-[10.5px] opacity-65 mt-0.5 leading-relaxed">
                                    {isJa ? meta.noteJa : meta.noteEn}
                                  </div>
                                  {meta.privacyNoteJa && (
                                    <div className="text-[10px] text-amber-400/90 mt-0.5 leading-relaxed">
                                      {isJa ? meta.privacyNoteJa : meta.privacyNoteEn}
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => moveTier(-1)}
                                  className="p-1 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-30 cursor-pointer"
                                  title={isJa ? '優先度を上げる' : 'Move Up'}
                                >
                                  <Icon name="ChevronUp" size={12} fluent={false} />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === aiProviderCfg.tierOrder.length - 1}
                                  onClick={() => moveTier(1)}
                                  className="p-1 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-30 cursor-pointer"
                                  title={isJa ? '優先度を下げる' : 'Move Down'}
                                >
                                  <Icon name="ChevronDown" size={12} fluent={false} />
                                </button>
                                <ToggleSwitch
                                  checked={enabled}
                                  onChange={(val) => {
                                    const next: AIProviderConfig = {
                                      ...aiProviderCfg,
                                      enabledTiers: { ...aiProviderCfg.enabledTiers, [tierId]: val },
                                      enablePuterFallback:
                                        tierId === 'puter' ? val : aiProviderCfg.enablePuterFallback,
                                    };
                                    setAiProviderCfg(next);
                                    saveAIProviderConfig(next);
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Third-Party Privacy & Quota Disclaimer */}
                    <div
                      className={`p-3 rounded-xl text-[10.5px] leading-relaxed border space-y-1 ${
                        isLight
                          ? 'bg-rose-50 border-rose-200 text-rose-950'
                          : 'bg-rose-500/10 border-rose-400/25 text-rose-100'
                      }`}
                    >
                      <div className="font-bold">
                        {isJa ? '機密情報・プライバシーと共有枠に関する注意' : 'Privacy & Shared Quota Notice'}
                      </div>
                      <div>
                        {isJa
                          ? '• 無料経路（g4f / LLM7 / Pollinations / Kilo / OVH / OpenRouter :free）へ送る内容は第三者サーバーを経由します。個人情報や機密情報は送信しないでください。'
                          : '• Free routes (g4f, LLM7, Pollinations, Kilo, OVH, OpenRouter :free) transmit prompts through third-party servers. Do not send personal or confidential data.'}
                      </div>
                      <div>
                        {isJa
                          ? '• Kilo の無料ルートはプロンプトがログされる可能性があり、OpenRouter の :free モデルはプロバイダ側で学習に利用される場合があります。g4f は規約グレーかつ不安定です。'
                          : '• Kilo free routes may log prompts, OpenRouter :free models may train on inputs, and g4f sits in a ToS gray area and breaks frequently.'}
                      </div>
                      <div>
                        {isJa
                          ? '• バックエンド経由の OpenRouter（環境変数 OPENROUTER_API_KEY）は全ユーザーで無料枠（約20回/分・1,000回/日）を共有します。フロントには開発者キーを一切埋め込んでいません。'
                          : '• Backend OpenRouter (env OPENROUTER_API_KEY) shares its free quota (~20 RPM / 1,000/day) across all users. No developer key is ever embedded in the frontend.'}
                      </div>
                    </div>
                  </div>

                  {aiTestMessage && (
                    <div
                      className={`p-3 rounded-xl text-xs border-l-2 ${
                        aiTestStatus === 'success'
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400'
                          : aiTestStatus === 'error'
                          ? 'border-rose-500 bg-rose-500/10 text-rose-400'
                          : 'border-sky-500 bg-sky-500/10 text-sky-400'
                      }`}
                    >
                      {aiTestMessage}
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          )}

          {/* ==================== 2. PERSONALIZATION CATEGORY ==================== */}
          {activeCategory === 'personalization' && (
            <motion.div
              key="cat-personalization"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
              className="max-w-4xl space-y-5"
            >
              {personalSubView === 'main' ? (
                <>
                  <div className="mb-5">
                    <h1 className="text-2xl font-bold tracking-tight">
                      {isJa ? '個人用設定' : 'Personalization'}
                    </h1>
                    <p className="text-xs opacity-50 mt-1">
                      {isJa
                        ? 'シェルレイアウト、Golden Sparkle / オーロラ背景、マテリアル質感、アクセントカラーをカスタマイズします'
                        : 'Customize shell layout, Golden Sparkle / Aurora backgrounds, surface materials, and accent colors'}
                    </p>
                  </div>

                  <div className={`${cardSurfaceClass} divide-y ${dividerClass}`}>
                    <div className="py-4 px-4 space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-4">
                          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500/25 to-slate-500/10 border border-indigo-400/30 text-indigo-300 flex items-center justify-center shrink-0">
                            <Icon name="Moon" size={19} />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-[13px] font-bold tracking-tight">
                                {isJa ? '外観モード' : 'Appearance Mode'}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-mono opacity-85">
                                {isJa ? '現在: ' : 'Current: '}
                                {themeMode === 'dynamic'
                                  ? isJa
                                    ? `動的・自動（${isWallpaperBright ? '白ベース＋背景色' : '黒ベース＋背景色'}）`
                                    : `Dynamic Auto (${isWallpaperBright ? 'Light Tint' : 'Dark Tint'})`
                                  : themeMode === 'dynamic-dark'
                                  ? isJa
                                    ? '動的（黒ベース固定）'
                                    : 'Dynamic (Dark Base)'
                                  : themeMode === 'dynamic-light'
                                  ? isJa
                                    ? '動的（白ベース固定）'
                                    : 'Dynamic (Light Base)'
                                  : themeMode === 'system'
                                  ? isJa
                                    ? `OS連動（${theme === 'dark' ? 'ダーク' : 'ライト'}）`
                                    : `OS Sync (${theme === 'dark' ? 'Dark' : 'Light'})`
                                  : themeMode === 'sunset-sunrise'
                                  ? isJa
                                    ? `時間連動（${theme === 'dark' ? '夜: ダーク' : '昼: ライト'}）`
                                    : `Time Sync (${theme === 'dark' ? 'Night: Dark' : 'Day: Light'})`
                                  : theme === 'dark'
                                  ? isJa
                                    ? 'ダーク'
                                    : 'Dark'
                                  : isJa
                                  ? 'ライト'
                                  : 'Light'}
                              </span>
                            </div>
                            <div className="text-[11px] opacity-60 mt-0.5">
                              {isJa
                                ? 'ダーク・ライトはアクセントカラーに関係なく指定色を維持します。「動的」は背景の明るさに応じてベースを自動調整します。'
                                : 'Dark & Light keep their specified colors regardless of Accent Color. Dynamic adapts base luminance to your wallpaper.'}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* 5 Distinct Appearance Mode Buttons: Dark, Light, Dynamic (Unified), OS Sync, Time Sync */}
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
                        {(
                          [
                            {
                              id: 'dark' as ThemeMode,
                              labelJa: 'ダーク',
                              labelEn: 'Dark',
                              subJa: '指定ダーク色を維持',
                              subEn: 'Dedicated dark surface',
                              icon: 'Moon',
                            },
                            {
                              id: 'light' as ThemeMode,
                              labelJa: 'ライト',
                              labelEn: 'Light',
                              subJa: '指定ライト色を維持',
                              subEn: 'Dedicated light surface',
                              icon: 'Sun',
                            },
                            {
                              id: 'dynamic' as ThemeMode,
                              labelJa: '動的',
                              labelEn: 'Dynamic',
                              subJa: '背景に応じ黒/白ベース自動判定',
                              subEn: 'Matches wallpaper luminance',
                              icon: 'Sparkles',
                            },
                            {
                              id: 'system' as ThemeMode,
                              labelJa: 'OS連動',
                              labelEn: 'OS Sync',
                              subJa: '端末のOS設定に合わせて切替',
                              subEn: 'Follows host OS theme',
                              icon: 'Monitor',
                            },
                            {
                              id: 'sunset-sunrise' as ThemeMode,
                              labelJa: '時間連動',
                              labelEn: 'Time Sync',
                              subJa: '昼(6〜18時)ライト / 夜ダーク',
                              subEn: 'Light by day, Dark at night',
                              icon: 'Clock',
                            },
                          ] as const
                        ).map((opt) => {
                          const active =
                            opt.id === 'dynamic'
                              ? isDynamicSurfaceMode
                              : themeMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                playSound('click');
                                setThemeMode(opt.id);
                              }}
                              className={`p-2.5 rounded-xl text-left transition flex flex-col justify-between border cursor-pointer ${
                                active
                                  ? 'bg-[var(--os-accent)] text-black font-bold border-transparent shadow-md'
                                  : isLight
                                  ? 'bg-slate-200/75 hover:bg-slate-300/75 text-slate-800 border-slate-300/80'
                                  : 'bg-white/5 hover:bg-white/10 text-white border-white/10'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-xs font-bold">{isJa ? opt.labelJa : opt.labelEn}</span>
                                <Icon name={opt.icon} size={14} />
                              </div>
                              <span className={`text-[10px] mt-1 leading-tight ${active ? 'opacity-85' : 'opacity-55'}`}>
                                {isJa ? opt.subJa : opt.subEn}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {/* A. When NOT in Dynamic Mode: Specifiable Dark Mode & Light Mode Colors (Independent of Accent Color) */}
                      {!isDynamicSurfaceMode && (
                        <div
                          className={`mt-2 p-3.5 rounded-xl border space-y-3 ${
                            isLight
                              ? 'bg-white/60 border-slate-300/80 text-slate-800'
                              : 'bg-black/30 border-white/15 text-white'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-bold">
                                {isJa ? '🎨 ダーク・ライトモードのベース色指定' : '🎨 Dark & Light Mode Base Colors'}
                              </div>
                              <div className="text-[10px] opacity-65">
                                {isJa
                                  ? 'アクセントカラーを変更してもテーマ色が連動して変わらない独立設計です。お好みのベース色を指定できます。'
                                  : 'Independent from Accent Color. Customize the base glass tint for dark and light modes.'}
                              </div>
                            </div>
                            {(darkModeColorHex !== '#0b0f19' || lightModeColorHex !== '#f8fafc') && (
                              <button
                                type="button"
                                onClick={() => {
                                  playSound('click');
                                  setDarkModeColorHex('#0b0f19');
                                  setLightModeColorHex('#f8fafc');
                                }}
                                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold cursor-pointer"
                              >
                                {isJa ? '標準色 (#0b0f19 / #f8fafc) に戻す' : 'Reset Default (#0b0f19 / #f8fafc)'}
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                            {/* Dark Mode Color Specifier */}
                            <div className="p-2.5 rounded-xl bg-black/25 border border-white/10 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-bold">
                                  {isJa ? '🌙 ダークモード時のベース色' : '🌙 Dark Mode Base'}
                                </span>
                                <span className="text-[10px] font-mono opacity-75">{darkModeColorHex}</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <input
                                  type="color"
                                  value={darkModeColorHex}
                                  onChange={(e) => setDarkModeColorHex(e.target.value)}
                                  className="w-7 h-7 rounded cursor-pointer border border-white/25 bg-transparent p-0"
                                />
                                <div className="flex flex-wrap gap-1.5">
                                  {[
                                    { hex: '#0b0f19', labelJa: '標準ダーク', labelEn: 'Standard Dark' },
                                    { hex: '#09090b', labelJa: 'ピュアブラック', labelEn: 'Pure Black' },
                                    { hex: '#071120', labelJa: 'ディープネイビー', labelEn: 'Deep Navy' },
                                    { hex: '#141418', labelJa: 'チャコール', labelEn: 'Charcoal' },
                                    { hex: '#0b1614', labelJa: 'フォレストダーク', labelEn: 'Forest Dark' },
                                  ].map((p) => (
                                    <button
                                      key={p.hex}
                                      type="button"
                                      onClick={() => {
                                        playSound('click');
                                        setDarkModeColorHex(p.hex);
                                      }}
                                      style={{ backgroundColor: p.hex }}
                                      className={`px-2 py-1 rounded-md text-[10px] text-white border transition cursor-pointer ${
                                        darkModeColorHex.toLowerCase() === p.hex
                                          ? 'border-[var(--os-accent)] ring-1 ring-[var(--os-accent)] font-bold'
                                          : 'border-white/20 opacity-80 hover:opacity-100'
                                      }`}
                                    >
                                      {isJa ? p.labelJa : p.labelEn}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>

                            {/* Light Mode Color Specifier */}
                            <div className="p-2.5 rounded-xl bg-white/10 border border-white/15 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-bold">
                                  {isJa ? '☀️ ライトモード時のベース色' : '☀️ Light Mode Base'}
                                </span>
                                <span className="text-[10px] font-mono opacity-75">{lightModeColorHex}</span>
                              </div>
                              <div className="flex items-center gap-2">
                                <input
                                  type="color"
                                  value={lightModeColorHex}
                                  onChange={(e) => setLightModeColorHex(e.target.value)}
                                  className="w-7 h-7 rounded cursor-pointer border border-slate-400/40 bg-transparent p-0"
                                />
                                <div className="flex flex-wrap gap-1.5">
                                  {[
                                    { hex: '#f8fafc', labelJa: '標準ライト', labelEn: 'Standard Light' },
                                    { hex: '#ffffff', labelJa: 'ピュアホワイト', labelEn: 'Pure White' },
                                    { hex: '#f1f5f9', labelJa: 'クールシルバー', labelEn: 'Cool Silver' },
                                    { hex: '#f0f7ff', labelJa: 'アイスホワイト', labelEn: 'Ice White' },
                                    { hex: '#faf7f2', labelJa: 'ウォームアイボリー', labelEn: 'Warm Ivory' },
                                  ].map((p) => (
                                    <button
                                      key={p.hex}
                                      type="button"
                                      onClick={() => {
                                        playSound('click');
                                        setLightModeColorHex(p.hex);
                                      }}
                                      style={{ backgroundColor: p.hex, color: '#0f172a' }}
                                      className={`px-2 py-1 rounded-md text-[10px] border transition cursor-pointer ${
                                        lightModeColorHex.toLowerCase() === p.hex
                                          ? 'border-[var(--os-accent)] ring-1 ring-[var(--os-accent)] font-bold'
                                          : 'border-slate-400/50 opacity-85 hover:opacity-100'
                                      }`}
                                    >
                                      {isJa ? p.labelJa : p.labelEn}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* B. When in Dynamic Mode: Unified Dynamic Base Selector */}
                      {isDynamicSurfaceMode && (
                        <div
                          className={`mt-2 p-3.5 rounded-xl border space-y-3 ${
                            isLight
                              ? 'bg-white/75 border-slate-300/80 text-slate-800'
                              : 'bg-black/35 border-white/15 text-white'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                              <span
                                className="w-7 h-7 rounded-lg border border-white/30 shadow-inner shrink-0"
                                style={{ background: 'var(--os-glass-window-bg)' }}
                                title={isJa ? 'Liquid Glass 透過ティントプレビュー' : 'Liquid Glass Tint Preview'}
                              />
                              <div>
                                <div className="text-xs font-bold flex items-center gap-1.5">
                                  <span>
                                    {isJa
                                      ? '動的ベース選択 ＆ Liquid Glass 背景色ブレンド'
                                      : 'Dynamic Base Selection & Liquid Glass Wallpaper Blend'}
                                  </span>
                                  <span
                                    className="inline-block w-2.5 h-2.5 rounded-full border border-white/40"
                                    style={{
                                      backgroundColor: `rgb(${activeThemeRgb[0]}, ${activeThemeRgb[1]}, ${activeThemeRgb[2]})`,
                                    }}
                                  />
                                </div>
                                <div className="text-[10px] opacity-70">
                                  {isJa
                                    ? themeMode === 'dynamic'
                                      ? `自動判定中: 現在の背景は「${isWallpaperBright ? '明色 → 白ベース' : '暗色 → 黒ベース'}」で背景色 RGB(${activeThemeRgb.join(', ')}) をブレンド中`
                                      : themeMode === 'dynamic-dark'
                                      ? `黒ベース固定中: 黒＋背景色 RGB(${activeThemeRgb.join(', ')}) をLiquid Glassにブレンド中`
                                      : `白ベース固定中: 白＋背景色 RGB(${activeThemeRgb.join(', ')}) をLiquid Glassにブレンド中`
                                    : themeMode === 'dynamic'
                                    ? `Auto mode: Blending ${isWallpaperBright ? 'Light' : 'Dark'} base with wallpaper RGB(${activeThemeRgb.join(', ')})`
                                    : themeMode === 'dynamic-dark'
                                    ? `Dark base locked: Blending black + wallpaper RGB(${activeThemeRgb.join(', ')})`
                                    : `Light base locked: Blending white + wallpaper RGB(${activeThemeRgb.join(', ')})`}
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* 3-Way Dynamic Base Selector */}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                playSound('click');
                                setThemeMode('dynamic');
                              }}
                              className={`p-2 rounded-xl text-[11px] font-bold transition cursor-pointer border text-left ${
                                themeMode === 'dynamic'
                                  ? 'bg-[var(--os-accent)] text-black border-transparent shadow-sm'
                                  : 'bg-white/10 hover:bg-white/15 border-white/10 opacity-80'
                              }`}
                            >
                              <div>{isJa ? '🔄 自動（黒/白ベース自動判定）' : '🔄 Auto (Adaptive Base)'}</div>
                              <div className="text-[9px] font-normal opacity-80 mt-0.5">
                                {isJa
                                  ? '背景が暗ければ黒、明るければ白をベースにします'
                                  : 'Uses dark or light base automatically from wallpaper luminance'}
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                playSound('click');
                                setThemeMode('dynamic-dark');
                              }}
                              className={`p-2 rounded-xl text-[11px] font-bold transition cursor-pointer border text-left ${
                                themeMode === 'dynamic-dark'
                                  ? 'bg-[var(--os-accent)] text-black border-transparent shadow-sm'
                                  : 'bg-white/10 hover:bg-white/15 border-white/10 opacity-80'
                              }`}
                            >
                              <div>{isJa ? '🌑 黒ベースを指定（黒＋背景色）' : '🌑 Dark Base (Black + Tint)'}</div>
                              <div className="text-[9px] font-normal opacity-80 mt-0.5">
                                {isJa
                                  ? '常に黒をベースにして壁紙の色をブレンド'
                                  : 'Always blend wallpaper hue over a dark surface'}
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                playSound('click');
                                setThemeMode('dynamic-light');
                              }}
                              className={`p-2 rounded-xl text-[11px] font-bold transition cursor-pointer border text-left ${
                                themeMode === 'dynamic-light'
                                  ? 'bg-[var(--os-accent)] text-black border-transparent shadow-sm'
                                  : 'bg-white/10 hover:bg-white/15 border-white/10 opacity-80'
                              }`}
                            >
                              <div>{isJa ? '🌕 白ベースを指定（白＋背景色）' : '🌕 Light Base (White + Tint)'}</div>
                              <div className="text-[9px] font-normal opacity-80 mt-0.5">
                                {isJa
                                  ? '常に白をベースにして壁紙の色をブレンド'
                                  : 'Always blend wallpaper hue over a light surface'}
                              </div>
                            </button>
                          </div>

                          {/* Optional Manual Dynamic Tint Override */}
                          <div className="pt-2 border-t border-current/10 flex flex-wrap items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2">
                              <label className="relative flex items-center gap-2 cursor-pointer px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/20 text-xs font-bold">
                                <input
                                  type="color"
                                  value={
                                    customThemeHex ||
                                    `#${activeThemeRgb
                                      .map((n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0'))
                                      .join('')}`
                                  }
                                  onChange={(e) => {
                                    setCustomThemeHex(e.target.value);
                                  }}
                                  className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                                />
                                <span>{isJa ? '動的ブレンド色を手動指定' : 'Custom Dynamic Tint'}</span>
                              </label>
                            </div>

                            {customThemeHex && (
                              <button
                                type="button"
                                onClick={() => {
                                  playSound('click');
                                  setCustomThemeHex(null);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 text-[11px] font-bold transition cursor-pointer"
                              >
                                {isJa ? '壁紙から自動抽出に戻す' : 'Auto Wallpaper'}
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        playSound('click');
                        setPersonalSubView('uistyle');
                      }}
                      className={`w-full flex items-center justify-between py-4 px-4 transition text-left group ${rowHoverClass}`}
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500/25 to-blue-500/10 border border-cyan-400/30 text-cyan-300 flex items-center justify-center shrink-0">
                          <Icon name="Layout" size={19} />
                        </div>
                        <div>
                          <div className="text-[13px] font-bold tracking-tight group-hover:text-[var(--os-accent)] transition-colors">
                            {isJa ? 'デスクトップシェル・UIスタイル' : 'Desktop Shell & UI Style'}
                          </div>
                          <div className="text-[11px] opacity-50 mt-0.5">
                            {isJa
                              ? 'GlassiumOS 6、Windows 11、macOS、Ubuntu などのシェル操作体系を切り替え'
                              : 'Switch between GlassiumOS 6, Windows 11, macOS, Ubuntu, and more'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="text-[11px] font-medium opacity-55">
                          {(() => {
                            const activeOpt = SHELL_MODES.find((sm) =>
                              sm.targetUiStyle
                                ? shellMode === 'windows' && uiStyle === sm.targetUiStyle
                                : shellMode === sm.id
                            );
                            return activeOpt ? (isJa ? activeOpt.labelJa : activeOpt.labelEn) : shellMode;
                          })()}
                        </span>
                        <Icon
                          name="ChevronRight"
                          size={15}
                          className="opacity-30 group-hover:opacity-90 group-hover:translate-x-0.5 transition"
                        />
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        playSound('click');
                        setActiveCategory('system');
                        setSystemSubView('display');
                      }}
                      className={`w-full flex items-center justify-between py-4 px-4 transition text-left group ${rowHoverClass}`}
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500/25 to-yellow-500/10 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0">
                          <Icon name="Image" size={19} />
                        </div>
                        <div>
                          <div className="text-[13px] font-bold tracking-tight group-hover:text-[var(--os-accent)] transition-colors">
                            {isJa ? '壁紙・Golden Sparkle・オーロラ背景' : 'Wallpapers, Golden Sparkle & Aurora'}
                          </div>
                          <div className="text-[11px] opacity-50 mt-0.5">
                            {isJa
                              ? 'マウス連動オーロラ、PS5風 Golden Sparkle、3D宇宙背景、カスタム画像'
                              : 'Mouse-interactive Aurora, Golden Sparkle, 3D cosmos, and custom images'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="text-[11px] font-medium opacity-45">
                          {wallpaper === 'golden-sparkle' || auroraColor === 'golden-sparkle'
                            ? isJa
                              ? 'ゴールデンスパークル'
                              : 'Golden Sparkle'
                            : getWallpaperLabel(wallpaper, isJa)}
                        </span>
                        <Icon
                          name="ChevronRight"
                          size={15}
                          className="opacity-30 group-hover:opacity-90 group-hover:translate-x-0.5 transition"
                        />
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        playSound('click');
                        setPersonalSubView('surface');
                      }}
                      className={`w-full flex items-center justify-between py-4 px-4 transition text-left group ${rowHoverClass}`}
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-fuchsia-500/25 to-purple-500/10 border border-fuchsia-400/30 text-fuchsia-300 flex items-center justify-center shrink-0">
                          <Icon name="Sparkles" size={19} />
                        </div>
                        <div>
                          <div className="text-[13px] font-bold tracking-tight group-hover:text-[var(--os-accent)] transition-colors">
                            {isJa ? 'サーフェスマテリアル質感' : 'Surface Material Engine'}
                          </div>
                          <div className="text-[11px] opacity-50 mt-0.5">
                            {isJa
                              ? 'Liquid Glass、Mica、Frosted Acrylic、High-Contrast Slate の質感切替'
                              : 'Switch between Liquid Glass, Mica, Frosted Acrylic, and High-Contrast Slate'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="text-[11px] font-medium opacity-45">{designEngine}</span>
                        <Icon
                          name="ChevronRight"
                          size={15}
                          className="opacity-30 group-hover:opacity-90 group-hover:translate-x-0.5 transition"
                        />
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        playSound('click');
                        setPersonalSubView('accent');
                      }}
                      className={`w-full flex items-center justify-between py-4 px-4 transition text-left group ${rowHoverClass}`}
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-rose-500/25 to-orange-500/10 border border-rose-400/30 text-rose-300 flex items-center justify-center shrink-0">
                          <Icon name="Palette" size={19} />
                        </div>
                        <div>
                          <div className="text-[13px] font-bold tracking-tight group-hover:text-[var(--os-accent)] transition-colors">
                            {isJa ? 'アクセントカラー' : 'Accent Color'}
                          </div>
                          <div className="text-[11px] opacity-50 mt-0.5">
                            {isJa
                              ? '背景の色や画像にあわせて自動変化する動的モードや24ビット自由色に対応'
                              : 'Supports Dynamic wallpaper color matching and 24-bit custom hues'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-white/30 shadow-xs"
                          style={{ backgroundColor: resolvedAccentHex }}
                        />
                        <span className="text-[11px] font-medium opacity-65">
                          {accentColor === 'dynamic' ? (isJa ? '動的' : 'Dynamic') : accentColor}
                        </span>
                        <Icon
                          name="ChevronRight"
                          size={15}
                          className="opacity-30 group-hover:opacity-90 group-hover:translate-x-0.5 transition"
                        />
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        playSound('click');
                        setPersonalSubView('glass');
                      }}
                      className={`w-full flex items-center justify-between py-4 px-4 transition text-left group ${rowHoverClass}`}
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/25 to-teal-500/10 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
                          <Icon name="Sliders" size={19} />
                        </div>
                        <div>
                          <div className="text-[13px] font-bold tracking-tight group-hover:text-[var(--os-accent)] transition-colors">
                            {isJa ? '光学ガラス詳細パラメータ' : 'Optical Glass Parameters'}
                          </div>
                          <div className="text-[11px] opacity-50 mt-0.5">
                            {isJa
                              ? 'すりガラスのぼかし量、ウィンドウ角丸、透過率、屈折度の微調整'
                              : 'Fine-tune blur radius, corner rounding, transparency, and refraction'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="text-[11px] font-mono opacity-45">{blurAmount}px</span>
                        <Icon
                          name="ChevronRight"
                          size={15}
                          className="opacity-30 group-hover:opacity-90 group-hover:translate-x-0.5 transition"
                        />
                      </div>
                    </button>
                  </div>

                  {/* Glasispect UI 2: Glass & UI Generation Model Studio */}
                  <div className={`${cardSurfaceClass} p-4 sm:p-5 space-y-4`}>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-400/30 via-indigo-400/20 to-pink-400/25 border border-sky-300/35 text-sky-300 flex items-center justify-center shrink-0">
                          <Icon name="Sparkles" size={19} />
                        </div>
                        <div>
                          <div className="text-[14px] font-bold tracking-tight">
                            {isJa ? 'Glasispect UI モデル' : 'Glasispect UI Model'}
                          </div>
                          <div className="text-[11px] opacity-60 mt-0.5">
                            {isJa
                              ? '押した位置から紙が燃えて穴が開くようにHDR黄金発光と微細粒子でUI全体を切り替えます'
                              : 'Burns organically from the pressed button with HDR golden glow and fine micro-particles'}
                          </div>
                        </div>
                      </div>
                      {uiStyle === 'glasispect2-glass' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            playSound('click');
                            const rect = e.currentTarget.getBoundingClientRect();
                            triggerLiquidGlassWave({
                              originX: e.clientX > 0 ? e.clientX : rect.left + rect.width / 2,
                              originY: e.clientY > 0 ? e.clientY : rect.top + rect.height / 2,
                              oldStyleId: 'glasispect2-material',
                              newStyleId: uiStyle,
                              colorHex: '#38bdf8',
                              secondaryHex: '#f7d57e',
                              durationMs: 4000,
                              intensity: 1.35,
                            });
                          }}
                          className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500/25 via-yellow-500/20 to-orange-500/25 hover:from-amber-500/35 hover:to-orange-500/35 border border-amber-300/40 text-amber-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Icon name="Sparkles" size={14} />
                          <span>{isJa ? '燃焼トランジションを再生' : 'Preview Burn Transition'}</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                      {(
                        [
                          {
                            id: 'glassium' as const,
                            title: isJa ? 'Glasispect UI（初代）' : 'Glasispect UI (1st Gen)',
                            subJa: 'ソリッドウィンドウ＋サイドバー＆上ピルのみすりガラスの初代UI',
                            subEn: 'Solid windows + frosted glass on sidebars, left dock & top pill',
                            previewBg:
                              'linear-gradient(135deg, rgba(6,182,212,0.52), rgba(59,130,246,0.4), rgba(15,23,42,0.86))',
                            borderActive: 'border-cyan-400 ring-1 ring-cyan-400/50',
                          },
                          {
                            id: 'glasispect-genui' as const,
                            title: 'Glasispect UI: Generative',
                            subJa: '初代UIベース＋json-render駆動の動的Generative UIキャンバス直結',
                            subEn: '1st-Gen solid base + live vercel-labs/json-render desktop canvas',
                            previewBg:
                              'linear-gradient(135deg, rgba(14,165,233,0.62), rgba(6,182,212,0.42), rgba(15,23,42,0.92))',
                            borderActive: 'border-sky-400 ring-1 ring-sky-400/50',
                          },
                          {
                            id: 'glasispect2-glass' as const,
                            title: 'Glasispect UI 2: Glass',
                            subJa: '全ウィンドウ屈折リキッドガラス・プリズム光沢・Glass Lens',
                            subEn: 'Full refractive Liquid Glass windows, prism edges & Glass Lens',
                            previewBg:
                              'linear-gradient(135deg, rgba(56,189,248,0.48), rgba(99,102,241,0.4), rgba(244,114,182,0.42))',
                            borderActive: 'border-sky-400 ring-1 ring-sky-400/50',
                          },
                          {
                            id: 'glasispect2-material' as const,
                            title: 'Glasispect UI 2: Material',
                            subJa: 'ルビー標準・革＆金属質感・4辺 Smart Hide',
                            subEn: 'Ruby default, leather/metal grain & 4-edge Smart Hide',
                            previewBg:
                              'linear-gradient(135deg, rgba(136,19,55,0.92), rgba(225,29,72,0.72), rgba(251,113,133,0.48))',
                            borderActive: 'border-rose-400 ring-1 ring-rose-400/50',
                          },
                        ] as const
                      ).map((model) => {
                        const active = shellMode === 'windows' && uiStyle === model.id;
                        return (
                          <button
                            key={model.id}
                            type="button"
                            onClick={(e) => handleSelectUiModel(model.id, e)}
                            className={`relative overflow-hidden rounded-2xl p-3.5 text-left border transition-all cursor-pointer ${
                              active
                                ? `${model.borderActive} bg-white/[0.08] shadow-lg`
                                : 'border-white/15 bg-white/[0.03] hover:bg-white/[0.07]'
                            }`}
                          >
                            <div
                              className="h-14 w-full rounded-xl mb-3 border border-white/25 relative overflow-hidden"
                              style={{ background: model.previewBg }}
                            >
                              {model.id === 'glasispect2-glass' && (
                                <div
                                  className="absolute inset-0 pointer-events-none"
                                  style={{
                                    boxShadow:
                                      'inset 0 1.5px 1px rgba(255,255,255,0.8), inset -2px 0 6px rgba(244,114,182,0.45), inset 2px 0 6px rgba(56,189,248,0.45)',
                                  }}
                                />
                              )}
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[13px] font-bold tracking-tight truncate">
                                {model.title}
                              </span>
                              {active && (
                                <Icon name="CheckCircle2" size={16} className="text-sky-400 shrink-0" />
                              )}
                            </div>
                            <p className="text-[11px] opacity-60 mt-1 leading-relaxed">
                              {isJa ? model.subJa : model.subEn}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    {/* Dedicated Liquid Glass Distortion & Optical Studio when Glasispect UI 2: Glass is Active */}
                    {uiStyle === 'glasispect2-glass' && (
                      <div className="pt-4 border-t border-current/10 space-y-5">
                        {/* Header + Reset */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-[13px] font-bold tracking-tight">
                              {isJa
                                ? 'Liquid Glass ゆがみ・光学詳細カスタマイズ'
                                : 'Liquid Glass Distortion & Optical Studio'}
                            </div>
                            <div className="text-[11px] opacity-60">
                              {isJa
                                ? 'SVG #glass-distortion のゆがみ度・周波数・ブラー・ティント・角丸をリアルタイム調整'
                                : 'Tune SVG #glass-distortion scale, frequency, smoothness, blur, tint & radius live'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              playSound('click');
                              updateGlass2Cfg({ ...DEFAULT_GLASS2_SETTINGS });
                            }}
                            className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] border border-white/15 text-[11px] font-semibold transition cursor-pointer whitespace-nowrap"
                          >
                            {isJa ? 'デフォルトに戻す' : 'Reset Defaults'}
                          </button>
                        </div>

                        {/* Live Interactive Liquid Glass Preview Stage */}
                        <div
                          className="relative overflow-hidden rounded-2xl p-5 sm:p-6 flex items-center justify-center border border-white/15"
                          style={{
                            background:
                              'linear-gradient(125deg, #0f172a 0%, #1d4ed8 32%, #7c3aed 64%, #db2777 100%)',
                          }}
                        >
                          {/* Geometric refraction reference grid behind the Liquid Glass card */}
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 opacity-45"
                            style={{
                              backgroundImage:
                                'linear-gradient(to right, rgba(255,255,255,0.34) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.34) 1px, transparent 1px)',
                              backgroundSize: '26px 26px',
                            }}
                          />
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute -top-10 -left-10 w-44 h-44 rounded-full blur-2xl bg-cyan-300/60"
                          />
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute -bottom-12 -right-8 w-48 h-48 rounded-full blur-2xl bg-amber-300/55"
                          />

                          {/* Live Liquid Glass Card using exact ::before + ::after (#glass-distortion) */}
                          <div className="liquid-glass-preview-card w-full max-w-[360px] overflow-hidden">
                            <div
                              className="relative z-10 p-5 flex flex-col gap-4 text-white"
                              style={{ textShadow: '0 1px 3px rgba(0,0,0,0.28)' }}
                            >
                              <div className="flex items-start justify-between">
                                <div className="flex items-center gap-3">
                                  <div className="w-9 h-9 rounded-full bg-white/10 border-2 border-sky-400 flex items-center justify-center shrink-0">
                                    <Icon name="User" size={16} className="text-sky-300" />
                                  </div>
                                  <div className="leading-tight">
                                    <div className="text-[13px] font-semibold">Glasispect UI 2</div>
                                    <div className="text-[11px] opacity-75">
                                      {isJa ? 'ライブ光学プレビュー' : 'Live Optical Preview'}
                                    </div>
                                  </div>
                                </div>
                                <Icon name="Bell" size={16} className="opacity-65" />
                              </div>

                              <div className="text-center space-y-1">
                                <div className="text-[15px] font-bold">
                                  {isJa ? 'Liquid Glass 屈折レンズ' : 'Liquid Glass Refraction'}
                                </div>
                                <div className="text-[11px] opacity-80 font-mono tabular-nums">
                                  scale {glass2Cfg.distortionScale} · freq{' '}
                                  {glass2Cfg.noiseFrequency.toFixed(3)} · blur {glass2Cfg.backdropBlur}px
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  playSound('click');
                                  updateGlass2Cfg({
                                    noiseSeed: Math.floor(1 + Math.random() * 199),
                                  });
                                }}
                                className="liquid-glass-btn w-full py-2 px-4 rounded-lg text-xs font-semibold text-white cursor-pointer"
                              >
                                {isJa ? 'ゆがみパターンをランダム更新' : 'Shuffle Distortion Pattern'}
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Quick Optical Presets */}
                        <div className="space-y-2">
                          <div className="text-[11px] font-bold opacity-75">
                            {isJa ? 'プリセット（ワンクリック適用）' : 'Optical Presets'}
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {(
                              [
                                {
                                  id: 'clear',
                                  ja: 'Liquid Clear (標準)',
                                  en: 'Liquid Clear',
                                  patch: {
                                    distortionScale: 85,
                                    noiseFrequency: 0.012,
                                    noiseSmoothness: 2,
                                    noiseOctaves: 2,
                                    noiseSeed: 92,
                                    backdropBlur: 0,
                                    tintOpacity: 6,
                                    tintColor: '#ffffff',
                                    innerGlow: 70,
                                    outerGlow: 32,
                                    borderRadius: 28,
                                  },
                                },
                                {
                                  id: 'soft',
                                  ja: 'Soft Frosted',
                                  en: 'Soft Frosted',
                                  patch: {
                                    distortionScale: 45,
                                    noiseFrequency: 0.010,
                                    noiseSmoothness: 3.5,
                                    noiseOctaves: 2,
                                    backdropBlur: 12,
                                    tintOpacity: 16,
                                    tintColor: '#e0f2fe',
                                    innerGlow: 65,
                                    outerGlow: 28,
                                    borderRadius: 24,
                                  },
                                },
                                {
                                  id: 'deep',
                                  ja: 'Deep Wave (強ゆがみ)',
                                  en: 'Deep Wave',
                                  patch: {
                                    distortionScale: 135,
                                    noiseFrequency: 0.018,
                                    noiseSmoothness: 1.5,
                                    noiseOctaves: 3,
                                    backdropBlur: 0,
                                    tintOpacity: 8,
                                    tintColor: '#ffffff',
                                    innerGlow: 82,
                                    outerGlow: 44,
                                    borderRadius: 30,
                                  },
                                },
                                {
                                  id: 'crystal',
                                  ja: 'Crystal Lens',
                                  en: 'Crystal Lens',
                                  patch: {
                                    distortionScale: 28,
                                    noiseFrequency: 0.006,
                                    noiseSmoothness: 4,
                                    noiseOctaves: 1,
                                    backdropBlur: 4,
                                    tintOpacity: 10,
                                    tintColor: '#ffffff',
                                    innerGlow: 75,
                                    outerGlow: 30,
                                    borderRadius: 28,
                                  },
                                },
                              ] as const
                            ).map((preset) => (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => {
                                  playSound('click');
                                  updateGlass2Cfg(preset.patch);
                                }}
                                className="px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.12] border border-white/12 text-[11px] font-semibold transition cursor-pointer text-left truncate"
                              >
                                {isJa ? preset.ja : preset.en}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Section 1: SVG Distortion Parameters */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {/* Distortion Scale */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold">
                                {isJa ? 'ゆがみ度（Scale）' : 'Distortion Scale'}
                              </span>
                              <span className="font-mono tabular-nums text-[11px] opacity-75">
                                {glass2Cfg.distortionScale}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={160}
                              step={1}
                              value={glass2Cfg.distortionScale}
                              onChange={(e) =>
                                updateGlass2Cfg({ distortionScale: Number(e.target.value) })
                              }
                              className="w-full accent-sky-400 cursor-pointer"
                            />
                          </div>

                          {/* Noise Frequency */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold">
                                {isJa ? '波の細かさ（Frequency）' : 'Wave Frequency'}
                              </span>
                              <span className="font-mono tabular-nums text-[11px] opacity-75">
                                {glass2Cfg.noiseFrequency.toFixed(3)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.003}
                              max={0.04}
                              step={0.001}
                              value={glass2Cfg.noiseFrequency}
                              onChange={(e) =>
                                updateGlass2Cfg({ noiseFrequency: Number(e.target.value) })
                              }
                              className="w-full accent-sky-400 cursor-pointer"
                            />
                          </div>

                          {/* Noise Smoothness (stdDeviation) */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold">
                                {isJa ? 'ゆがみの滑らかさ（Smoothness）' : 'Distortion Smoothness'}
                              </span>
                              <span className="font-mono tabular-nums text-[11px] opacity-75">
                                {glass2Cfg.noiseSmoothness.toFixed(1)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={8}
                              step={0.5}
                              value={glass2Cfg.noiseSmoothness}
                              onChange={(e) =>
                                updateGlass2Cfg({ noiseSmoothness: Number(e.target.value) })
                              }
                              className="w-full accent-sky-400 cursor-pointer"
                            />
                          </div>

                          {/* Backdrop Blur */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold">
                                {isJa ? '背景ブラー量（Backdrop Blur）' : 'Backdrop Blur'}
                              </span>
                              <span className="font-mono tabular-nums text-[11px] opacity-75">
                                {glass2Cfg.backdropBlur}px
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={32}
                              step={1}
                              value={glass2Cfg.backdropBlur}
                              onChange={(e) =>
                                updateGlass2Cfg({ backdropBlur: Number(e.target.value) })
                              }
                              className="w-full accent-sky-400 cursor-pointer"
                            />
                          </div>

                          {/* Tint Opacity */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold">
                                {isJa ? 'ガラスのティント濃度（不透明度）' : 'Glass Tint Opacity'}
                              </span>
                              <span className="font-mono tabular-nums text-[11px] opacity-75">
                                {glass2Cfg.tintOpacity}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={60}
                              step={1}
                              value={glass2Cfg.tintOpacity}
                              onChange={(e) =>
                                updateGlass2Cfg({ tintOpacity: Number(e.target.value) })
                              }
                              className="w-full accent-sky-400 cursor-pointer"
                            />
                          </div>

                          {/* Corner Radius */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold">
                                {isJa ? '角丸の大きさ（Radius）' : 'Corner Radius'}
                              </span>
                              <span className="font-mono tabular-nums text-[11px] opacity-75">
                                {glass2Cfg.borderRadius}px
                              </span>
                            </div>
                            <input
                              type="range"
                              min={10}
                              max={36}
                              step={1}
                              value={glass2Cfg.borderRadius}
                              onChange={(e) =>
                                updateGlass2Cfg({ borderRadius: Number(e.target.value) })
                              }
                              className="w-full accent-sky-400 cursor-pointer"
                            />
                          </div>

                          {/* Inner Specular Highlight */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold">
                                {isJa ? '内側ハイライト光沢' : 'Inner Edge Highlight'}
                              </span>
                              <span className="font-mono tabular-nums text-[11px] opacity-75">
                                {glass2Cfg.innerGlow}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={1}
                              value={glass2Cfg.innerGlow}
                              onChange={(e) =>
                                updateGlass2Cfg({ innerGlow: Number(e.target.value) })
                              }
                              className="w-full accent-sky-400 cursor-pointer"
                            />
                          </div>

                          {/* Outer Glow & Prism Edge */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold">
                                {isJa ? '外側グロー光沢' : 'Outer Rim Glow'}
                              </span>
                              <span className="font-mono tabular-nums text-[11px] opacity-75">
                                {glass2Cfg.outerGlow}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={1}
                              value={glass2Cfg.outerGlow}
                              onChange={(e) =>
                                updateGlass2Cfg({ outerGlow: Number(e.target.value) })
                              }
                              className="w-full accent-sky-400 cursor-pointer"
                            />
                          </div>

                          {/* Prism Chromatic Edge */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold">
                                {isJa ? 'プリズム色収差エッジ強度' : 'Prism Chromatic Edge Intensity'}
                              </span>
                              <span className="font-mono tabular-nums text-[11px] opacity-75">
                                {glass2Cfg.prismIntensity}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={1}
                              value={glass2Cfg.prismIntensity}
                              onChange={(e) =>
                                updateGlass2Cfg({ prismIntensity: Number(e.target.value) })
                              }
                              className="w-full accent-sky-400 cursor-pointer"
                            />
                          </div>

                          {/* Seed + Shuffle */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold">
                                {isJa ? 'ゆがみパターン（Seed）' : 'Distortion Seed'}
                              </span>
                              <div className="flex items-center gap-2">
                                <span className="font-mono tabular-nums text-[11px] opacity-75">
                                  #{glass2Cfg.noiseSeed}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateGlass2Cfg({
                                      noiseSeed: Math.floor(1 + Math.random() * 199),
                                    })
                                  }
                                  className="px-2 py-0.5 rounded-md bg-white/10 hover:bg-white/20 text-[10px] font-semibold cursor-pointer"
                                >
                                  {isJa ? 'ランダム' : 'Random'}
                                </button>
                              </div>
                            </div>
                            <input
                              type="range"
                              min={1}
                              max={200}
                              step={1}
                              value={glass2Cfg.noiseSeed}
                              onChange={(e) =>
                                updateGlass2Cfg({ noiseSeed: Number(e.target.value) })
                              }
                              className="w-full accent-sky-400 cursor-pointer"
                            />
                          </div>
                        </div>

                        {/* Tint Color Swatches & Octaves Row */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="rounded-xl px-3.5 py-2.5 bg-white/[0.04] border border-white/10 flex items-center justify-between gap-3">
                            <div>
                              <div className="text-xs font-semibold">
                                {isJa ? 'ガラスのティント色' : 'Glass Tint Color'}
                              </div>
                              <div className="text-[10px] opacity-55 font-mono">
                                {glass2Cfg.tintColor.toUpperCase()}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {['#ffffff', '#bae6fd', '#ddd6fe', '#fbcfe8', '#0f172a'].map((hex) => (
                                <button
                                  key={hex}
                                  type="button"
                                  onClick={() => updateGlass2Cfg({ tintColor: hex })}
                                  title={hex}
                                  className={`w-5 h-5 rounded-full border cursor-pointer transition ${
                                    glass2Cfg.tintColor.toLowerCase() === hex
                                      ? 'ring-2 ring-sky-400 border-white scale-110'
                                      : 'border-white/30 hover:scale-105'
                                  }`}
                                  style={{ backgroundColor: hex }}
                                />
                              ))}
                              <input
                                type="color"
                                value={glass2Cfg.tintColor}
                                onChange={(e) => updateGlass2Cfg({ tintColor: e.target.value })}
                                aria-label="Custom tint color"
                                className="w-6 h-6 rounded-md bg-transparent border border-white/20 cursor-pointer"
                              />
                            </div>
                          </div>

                          <div className="rounded-xl px-3.5 py-2.5 bg-white/[0.04] border border-white/10 flex items-center justify-between gap-3">
                            <div>
                              <div className="text-xs font-semibold">
                                {isJa ? 'ゆがみの複雑さ（Octaves）' : 'Turbulence Octaves'}
                              </div>
                              <div className="text-[10px] opacity-55">
                                {isJa ? '数値が高いほど微細な揺らぎ' : 'Higher adds finer ripples'}
                              </div>
                            </div>
                            <div className="flex items-center gap-1">
                              {[1, 2, 3, 4].map((oct) => (
                                <button
                                  key={oct}
                                  type="button"
                                  onClick={() => updateGlass2Cfg({ noiseOctaves: oct })}
                                  className={`w-7 h-7 rounded-lg text-xs font-mono font-bold transition cursor-pointer ${
                                    glass2Cfg.noiseOctaves === oct
                                      ? 'bg-sky-400 text-slate-950'
                                      : 'bg-white/10 hover:bg-white/20'
                                  }`}
                                >
                                  {oct}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div className="rounded-xl px-3.5 py-2.5 bg-sky-500/10 border border-sky-400/25 text-[11px] leading-relaxed flex items-center gap-2.5">
                          <Icon name="Eye" size={15} className="text-sky-300 shrink-0" />
                          <span>
                            {isJa
                              ? 'Glass Lens：Altキー長押し、または各ウィンドウ右上の目アイコンで手前ウィンドウを光学透過レンズ化し、背面のウィンドウを鮮明に透かして確認できます。'
                              : 'Glass Lens: Hold Alt or click the Eye icon on any window title bar to turn the foreground window into a clear see-through optical lens.'}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Unified Glasispect UI 2: Material Studio (only mounted under Material 2 mode) */}
                  {uiStyle === 'glasispect2-material' && renderGlassium6BetaStudio()}

                  {/* Global 2.5D Frosted Glass / Classic Icon Style Switcher (available across all 3 models) */}
                  {renderGlobalIconStyleCard()}
                </>
              ) : personalSubView === 'uistyle' ? (
                /* ---------------- UI STYLE WITH DISTINCT DIAGRAMS ---------------- */
                <div className="space-y-6">
                  {renderBreadcrumbHeader('デスクトップシェル・UIスタイル', 'Desktop Shell & UI Style', () => setPersonalSubView('main'))}

                  {/* Quick Glasispect UI 2 Model Switcher inside UI Style subview */}
                  <div className={`${cardSurfaceClass} p-4 sm:p-5 space-y-3.5`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="text-[13px] font-bold tracking-tight leading-snug">
                          {isJa ? 'Glasispect UI 世代・光学モデル' : 'Glasispect UI Optical Model'}
                        </div>
                        <div className="text-[11px] opacity-65 leading-relaxed">
                          {isJa
                            ? 'ボタンを押した地点から液体ウェーブで切り替え'
                            : 'Switches with a button-origin luminous liquid wave'}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          { id: 'glassium' as const, label: isJa ? 'Glasispect UI（初代）' : 'Glasispect UI (1st Gen)' },
                          { id: 'glasispect-genui' as const, label: 'Glasispect UI: Generative' },
                          { id: 'glasispect2-glass' as const, label: 'Glasispect UI 2: Glass' },
                          { id: 'glasispect2-material' as const, label: 'Glasispect UI 2: Material' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={(e) => handleSelectUiModel(m.id, e)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                            shellMode === 'windows' && uiStyle === m.id
                              ? 'bg-sky-500/25 border-sky-400 text-sky-200 shadow-sm'
                              : 'bg-white/[0.04] border-white/15 hover:bg-white/[0.09]'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className={`${cardSurfaceClass} divide-y ${dividerClass}`}>
                    {SHELL_MODES.map((sm) => {
                      const selected = sm.targetUiStyle
                        ? shellMode === 'windows' && uiStyle === sm.targetUiStyle
                        : shellMode === sm.id;
                      return (
                        <button
                          key={sm.key ?? sm.id}
                          type="button"
                          onClick={(e) => handleSelectShellMode(sm.id, e, sm.targetUiStyle)}
                          className={`w-full py-3.5 px-4 text-left transition flex items-center gap-4 cursor-pointer ${
                            selected ? 'bg-[var(--os-accent)]/10' : rowHoverClass
                          }`}
                        >
                          <div className="w-36 shrink-0 rounded-lg overflow-hidden border border-white/10">
                            <ShellMockupDiagram type={sm.mockupType} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={`text-[13px] font-bold tracking-tight ${selected ? 'text-[var(--os-accent)]' : ''}`}>
                                {isJa ? sm.labelJa : sm.labelEn}
                              </span>
                              {(sm.badgeJa || sm.badgeEn) && (
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white/10 opacity-75">
                                  {isJa ? sm.badgeJa : sm.badgeEn}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] opacity-55 mt-0.5">{isJa ? sm.descJa : sm.descEn}</div>
                          </div>
                          {selected && <Icon name="CheckCircle2" size={18} className="text-[var(--os-accent)] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : personalSubView === 'surface' ? (
                /* ---------------- SURFACE MATERIAL ENGINE ---------------- */
                <div className="space-y-6">
                  {renderBreadcrumbHeader('サーフェスマテリアル質感', 'Surface Material Engine', () => setPersonalSubView('main'))}

                  {/* Material 2 dedicated studio is unified under Personalization -> Glasispect UI 2: Material */}

                  <div className={`${cardSurfaceClass} divide-y ${dividerClass}`}>
                    {DESIGN_ENGINES.map((de) => {
                      const selected = designEngine === de.id;
                      return (
                        <button
                          key={de.id}
                          type="button"
                          onClick={() => handleSelectSurfaceEngine(de.id)}
                          className={`w-full py-3.5 px-4 text-left transition flex items-center justify-between gap-4 ${
                            selected ? 'bg-[var(--os-accent)]/10' : rowHoverClass
                          }`}
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <div className="w-14 h-9 rounded-lg border border-white/15 shrink-0" style={{ background: de.cssBg }} />
                            <div>
                              <div className={`text-[13px] font-bold tracking-tight ${selected ? 'text-[var(--os-accent)]' : ''}`}>
                                {isJa ? de.labelJa : de.labelEn}
                              </div>
                              <div className="text-[11px] opacity-50 mt-0.5">{isJa ? de.descJa : de.descEn}</div>
                            </div>
                          </div>
                          {selected && <Icon name="CheckCircle2" size={18} className="text-[var(--os-accent)] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : personalSubView === 'accent' ? (
                /* ---------------- ACCENT COLOR (FREE 24-BIT PICKER + CONTINUOUS DYNAMIC + PRESETS) ---------------- */
                <div className="space-y-6">
                  {renderBreadcrumbHeader('アクセントカラー・自由色選択', 'Accent & Glass Tint Color', () => setPersonalSubView('main'))}

                  {/* 1. Free 24-Bit Custom Color Picker Card */}
                  <div className={`${cardSurfaceClass} p-4 space-y-4`}>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span
                          className="w-10 h-10 rounded-2xl border border-white/30 shadow-md flex items-center justify-center shrink-0"
                          style={{ background: 'var(--os-glass-window-bg)' }}
                        >
                          <span
                            className="w-5 h-5 rounded-full border border-white/80 shadow-xs"
                            style={{ backgroundColor: resolvedAccentHex }}
                          />
                        </span>
                        <div>
                          <div className="text-sm font-bold flex items-center gap-2">
                            <span>{isJa ? '自由カラーピッカー' : 'Free 24-Bit Color Picker'}</span>
                            <span className="px-2 py-0.5 rounded-full bg-[var(--os-accent)]/20 text-[var(--os-accent)] font-mono text-[11px]">
                              {resolvedAccentHex}
                            </span>
                          </div>
                          <p className="text-[11px] opacity-60 mt-0.5">
                            {isJa
                              ? 'プリセットに縛られず好きな色を自由に選択できます。選択した色はOS全体のアプリ背景とLiquid Glassのガラス色に反映されます。'
                              : 'Freely choose any 24-bit color without preset restrictions. Reflects across all OS apps and Liquid Glass tint.'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <label className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--os-accent)] text-black font-bold text-xs cursor-pointer shadow-sm hover:brightness-110 transition">
                          <input
                            type="color"
                            value={resolvedAccentHex}
                            onChange={(e) => {
                              const hex = e.target.value;
                              setAccentColor(hex);
                            }}
                            className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                          />
                          <span>{isJa ? 'カラーパレットを開く' : 'Open Color Picker'}</span>
                        </label>
                      </div>
                    </div>

                    {/* Interactive Continuous Hue Strip */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] opacity-75">
                        <span>{isJa ? '連続スペクトラムバー（テーマベース色は不変）' : 'Continuous Hue Spectrum'}</span>
                        <span className="font-mono">RGB({resolvedAccentRgb})</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={360}
                        defaultValue={195}
                        onChange={(e) => {
                          const h = Number(e.target.value);
                          // Convert HSL(h, 88%, 56%) to #rrggbb
                          const s = 0.88;
                          const l = 0.56;
                          const c = (1 - Math.abs(2 * l - 1)) * s;
                          const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
                          const m = l - c / 2;
                          let r1 = 0, g1 = 0, b1 = 0;
                          if (h < 60) { r1 = c; g1 = x; b1 = 0; }
                          else if (h < 120) { r1 = x; g1 = c; b1 = 0; }
                          else if (h < 180) { r1 = 0; g1 = c; b1 = x; }
                          else if (h < 240) { r1 = 0; g1 = x; b1 = c; }
                          else if (h < 300) { r1 = x; g1 = 0; b1 = c; }
                          else { r1 = c; g1 = 0; b1 = x; }
                          const toH = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
                          const hex = `#${toH(r1)}${toH(g1)}${toH(b1)}`;
                          setAccentColor(hex);
                        }}
                        style={{
                          background:
                            'linear-gradient(90deg, #ff3b30 0%, #ff9500 17%, #ffcc00 33%, #34c759 50%, #00c7be 67%, #007aff 83%, #af52de 92%, #ff2d55 100%)',
                        }}
                        className="w-full h-3 rounded-full appearance-none cursor-pointer border border-white/25"
                      />
                    </div>
                  </div>

                  {/* 2. Dynamic Mode & Quick Presets */}
                  <div className={`${cardSurfaceClass} divide-y ${dividerClass}`}>
                    {ACCENT_COLOR_PRESETS.map((p) => {
                      const selected = accentColor === p.id;
                      const isDynamic = p.id === 'dynamic';
                      const swatchColor = isDynamic ? resolvedAccentHex : p.hex;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            playSound('click');
                            setAccentColor(p.id);
                          }}
                          className={`w-full py-4 px-4 flex items-center justify-between transition text-left ${
                            selected ? 'bg-[var(--os-accent)]/10 font-bold' : rowHoverClass
                          }`}
                        >
                          <div className="flex items-center gap-3.5 min-w-0 pr-3">
                            <span
                              className="w-6 h-6 rounded-full shrink-0 shadow-sm border border-white/25 flex items-center justify-center"
                              style={{
                                background: isDynamic
                                  ? `conic-gradient(from 0deg, #38bdf8, #a855f7, #f43f5e, #f59e0b, #10b981, #38bdf8)`
                                  : swatchColor,
                              }}
                            >
                              {isDynamic && (
                                <span
                                  className="w-3 h-3 rounded-full border border-white/80"
                                  style={{ backgroundColor: resolvedAccentHex }}
                                />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className={`text-[13px] font-bold tracking-tight ${selected ? 'text-[var(--os-accent)]' : ''}`}>
                                  {isDynamic
                                    ? isJa
                                      ? '動的（壁紙から連続抽出）'
                                      : 'Dynamic (Continuous Wallpaper Extract)'
                                    : isJa
                                    ? p.labelJa
                                    : p.label}
                                </span>
                                {isDynamic && (
                                  <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 text-[10px] font-mono">
                                    {isJa
                                      ? `現在色: ${resolvedAccentHex}（${theme === 'dark' ? 'ダーク最適化' : 'ライト最適化'}）`
                                      : `Active: ${resolvedAccentHex} (${theme === 'dark' ? 'Dark Tuned' : 'Light Tuned'})`}
                                  </span>
                                )}
                              </div>
                              {(isJa ? p.descJa : p.descEn || p.descJa) && (
                                <div className="text-[11px] opacity-60 mt-0.5 leading-relaxed">
                                  {isJa ? p.descJa : p.descEn || p.descJa}
                                </div>
                              )}
                            </div>
                          </div>
                          {selected && <Icon name="CheckCircle2" size={18} className="text-[var(--os-accent)] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                /* ---------------- GLASS PARAMETERS ---------------- */
                <div className="space-y-6">
                  {renderBreadcrumbHeader('光学ガラス詳細パラメータ', 'Optical Glass Parameters', () => setPersonalSubView('main'))}

                  <div className="space-y-5 text-xs">
                    <CustomSlider
                      min={4}
                      max={60}
                      value={blurAmount}
                      onChange={setBlurAmount}
                      label={isJa ? 'すりガラスのぼかし量' : 'Backdrop Blur Radius'}
                      valueText={`${blurAmount}px`}
                    />
                    <CustomSlider
                      min={0}
                      max={36}
                      value={cornerRadius}
                      onChange={setCornerRadius}
                      label={isJa ? 'ウィンドウ角丸' : 'Window Corner Radius'}
                      valueText={`${cornerRadius}px`}
                    />
                    <CustomSlider
                      min={10}
                      max={95}
                      value={transparency}
                      onChange={setTransparency}
                      label={isJa ? 'サーフェス不透明度' : 'Surface Opacity'}
                      valueText={`${transparency}%`}
                    />
                    <CustomSlider
                      min={0}
                      max={100}
                      value={glassWobble}
                      onChange={setGlassWobble}
                      label={isJa ? '液体ガラス屈折量' : 'Liquid Glass Refraction'}
                      valueText={`${glassWobble}%`}
                    />
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* ==================== 3. APPS CATEGORY ==================== */}
          {activeCategory === 'apps' && (
            <motion.div
              key="cat-apps"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
              className="max-w-4xl space-y-4"
            >
              <div className="mb-5">
                <h1 className="text-2xl font-bold tracking-tight">
                  {isJa ? 'インストール済みアプリ' : 'Installed Apps'}
                </h1>
                <p className="text-xs opacity-50 mt-1">
                  {isJa
                    ? 'システム標準アプリおよび追加アプリの一覧とクイック起動'
                    : 'View and launch installed system applications'}
                </p>
              </div>

              <input
                type="text"
                value={appSearch}
                onChange={(e) => setAppSearch(e.target.value)}
                placeholder={isJa ? 'アプリ名で検索...' : 'Search apps...'}
                className={`w-full px-3.5 py-2.5 text-xs rounded-xl border outline-none ${
                  isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-white/[0.03] border-white/[0.1] text-white'
                }`}
              />

              <div className={`${cardSurfaceClass} divide-y ${dividerClass}`}>
                {installedApps
                  .filter((a) => !appSearch || a.name.toLowerCase().includes(appSearch.toLowerCase()))
                  .map((app) => (
                    <div key={app.id} className="flex items-center justify-between py-3.5 px-4">
                      <div className="flex items-center gap-3.5">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500/20 to-indigo-500/10 border border-white/15 text-[var(--os-accent)] flex items-center justify-center shrink-0">
                          <Icon name={app.icon || 'AppWindow'} size={19} />
                        </div>
                        <div>
                          <div className="text-[13px] font-bold tracking-tight">{app.name}</div>
                          <div className="text-[11px] opacity-50 mt-0.5">{app.description}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openApp(app.appId as AppId)}
                        className="px-3.5 py-1.5 rounded-xl bg-[var(--os-accent)] text-black text-xs font-bold shadow hover:brightness-110"
                      >
                        {isJa ? '開く' : 'Open'}
                      </button>
                    </div>
                  ))}
              </div>
            </motion.div>
          )}

          {/* ==================== 4. ACCOUNTS CATEGORY ==================== */}
          {activeCategory === 'accounts' && (
            <motion.div
              key="cat-accounts"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
              className="max-w-4xl space-y-4"
            >
              {accountsSubView === 'main' ? (
                <>
                  <div className="mb-5">
                    <h1 className="text-2xl font-bold tracking-tight">
                      {isJa ? 'アカウント' : 'Accounts'}
                    </h1>
                    <p className="text-xs opacity-50 mt-1">
                      {isJa
                        ? 'ユーザープロファイル、セキュリティPIN、権限グループを管理します'
                        : 'Manage user profile, security PIN, and permission groups'}
                    </p>
                  </div>

                  <div className={`${cardSurfaceClass} divide-y ${dividerClass}`}>
                    <button
                      type="button"
                      onClick={() => {
                        playSound('click');
                        setAccountsSubView('profile');
                      }}
                      className={`w-full flex items-center justify-between py-4 px-4 transition text-left group ${rowHoverClass}`}
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500/25 to-orange-500/10 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0">
                          <Icon name="User" size={19} />
                        </div>
                        <div>
                          <div className="text-[13px] font-bold tracking-tight group-hover:text-[var(--os-accent)] transition-colors">
                            {isJa ? 'ユーザープロファイルとアバター' : 'User Profile & Avatar'}
                          </div>
                          <div className="text-[11px] opacity-50 mt-0.5">
                            {isJa ? '表示名、アバターアイコン、権限グループの設定' : 'Display name, avatar icon, and role group'}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="text-[11px] font-medium opacity-45">{profileName}</span>
                        <Icon
                          name="ChevronRight"
                          size={15}
                          className="opacity-30 group-hover:opacity-90 group-hover:translate-x-0.5 transition"
                        />
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        playSound('click');
                        setAccountsSubView('security');
                      }}
                      className={`w-full flex items-center justify-between py-4 px-4 transition text-left group ${rowHoverClass}`}
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/25 to-teal-500/10 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
                          <Icon name="Key" size={19} />
                        </div>
                        <div>
                          <div className="text-[13px] font-bold tracking-tight group-hover:text-[var(--os-accent)] transition-colors">
                            {isJa ? 'サインインとPINセキュリティ' : 'Sign-In & PIN Security'}
                          </div>
                          <div className="text-[11px] opacity-50 mt-0.5">
                            {isJa ? 'パスワード変更とロック解除PINコードの設定' : 'Password and 4-digit unlock PIN configuration'}
                          </div>
                        </div>
                      </div>
                      <Icon
                        name="ChevronRight"
                        size={15}
                        className="opacity-30 group-hover:opacity-90 group-hover:translate-x-0.5 transition"
                      />
                    </button>
                  </div>

                  {/* Shell Settings Account Sync Card (Step 11-5: Non-secret allowlist) */}
                  <div className={`${cardSurfaceClass} divide-y ${dividerClass}`}>
                    <div className="py-4 px-4 space-y-3.5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-3.5">
                          <div className="w-10 h-10 rounded-xl bg-[var(--os-accent)]/15 border border-[var(--os-accent)]/30 text-[var(--os-accent)] flex items-center justify-center shrink-0">
                            <Icon name="RefreshCw" size={19} />
                          </div>
                          <div>
                            <div className="text-[13px] font-bold tracking-tight">
                              {isJa ? 'シェル設定のアカウント同期' : 'Shell Settings Account Sync'}
                            </div>
                            <div className="text-[11px] opacity-60 mt-0.5 leading-snug">
                              {shellSyncStatus === 'signed-out'
                                ? isJa
                                  ? '未ログインのため端末ローカルのみに保存されます。Firebase アカウントでログインすると複数端末間で自動同期します。'
                                  : 'Signed out — settings stay local to this device. Sign in with Firebase to sync across devices.'
                                : shellSyncStatus === 'disabled'
                                ? isJa
                                  ? 'クラウド同期はオフです。設定はこの端末のローカルストレージのみに保存されます。'
                                  : 'Cloud sync is paused. Preferences are stored locally on this device only.'
                                : shellSyncStatus === 'syncing'
                                ? isJa
                                  ? 'Firestore アカウント設定と同期しています…'
                                  : 'Syncing allowlisted preferences with your account…'
                                : shellSyncStatus === 'offline'
                                ? isJa
                                  ? 'オフラインのためローカル保存で動作中です。再接続時に自動で最新設定を同期します。'
                                  : 'Offline — running on local storage and will converge automatically once online.'
                                : shellSyncStatus === 'error'
                                ? isJa
                                  ? `クラウド同期を一時スキップしローカル動作を継続中（${shellSyncErrorCode || 'sync-error'}）`
                                  : `Cloud sync fallback active — continuing locally (${shellSyncErrorCode || 'sync-error'})`
                                : isJa
                                ? `アカウント同期が有効です${shellSyncAccountEmail ? `（${shellSyncAccountEmail}）` : ''}`
                                : `Account sync active${shellSyncAccountEmail ? ` (${shellSyncAccountEmail})` : ''}`}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          <button
                            type="button"
                            disabled={
                              shellSyncStatus === 'signed-out' ||
                              !shellSyncEnabled ||
                              shellSyncStatus === 'syncing'
                            }
                            onClick={() => {
                              playSound('click');
                              void syncShellSettingsNow();
                            }}
                            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold transition ${
                              shellSyncStatus === 'signed-out' ||
                              !shellSyncEnabled ||
                              shellSyncStatus === 'syncing'
                                ? 'opacity-40 cursor-not-allowed bg-white/10'
                                : 'bg-[var(--os-accent)] text-black hover:opacity-90 cursor-pointer'
                            }`}
                          >
                            {shellSyncStatus === 'syncing'
                              ? isJa
                                ? '同期中…'
                                : 'Syncing…'
                              : isJa
                              ? '今すぐ同期'
                              : 'Sync Now'}
                          </button>
                          <ToggleSwitch
                            checked={shellSyncEnabled}
                            onChange={(next) => {
                              playSound('click');
                              setShellSyncEnabled(next);
                            }}
                          />
                        </div>
                      </div>

                      <div
                        className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px] p-3 rounded-xl border ${
                          isLight
                            ? 'bg-slate-200/55 border-slate-300/70'
                            : 'bg-black/20 border-white/10'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="font-bold opacity-85">
                            {isJa ? '同期対象（非機密 Allowlist）' : 'Synced (Non-Secret Allowlist)'}
                          </div>
                          <p className="opacity-65 leading-relaxed">
                            {isJa
                              ? 'シェルモード・UIスタイル・テーマ・アクセント色・表示言語・タスクバー配置/自動非表示/形状（モード別）・ピン留めアプリ・オプトイン時のMusic嗜好設定'
                              : 'Shell mode, UI style, theme, accent color, language, 4-edge dock & hide layout (per mode), pinned dock apps, and opt-in Music taste settings.'}
                          </p>
                        </div>
                        <div className="space-y-1">
                          <div className="font-bold opacity-85">
                            {isJa ? '端末ローカル専用（同期しない）' : 'Local-Only (Never Synced)'}
                          </div>
                          <p className="opacity-65 leading-relaxed">
                            {isJa
                              ? 'Lite Mode（端末性能差のため除外）・PIN／パスワード・APIキー・GitHub PAT・OAuthトークン・Roblox Cookie・カスタムプロキシURL・カスタム壁紙データ'
                              : 'Lite Mode (device-specific), PIN/passwords, API keys, GitHub PAT, OAuth tokens, Roblox cookies, custom proxy URLs, and custom wallpaper data.'}
                          </p>
                        </div>
                      </div>

                      {shellLastSyncedAt ? (
                        <div className="text-[10px] opacity-55">
                          {isJa
                            ? `最終同期: ${new Date(shellLastSyncedAt).toLocaleString('ja-JP')}`
                            : `Last synced: ${new Date(shellLastSyncedAt).toLocaleString('en-US')}`}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {/* Expanded App Data Cloud Sync Card (Step 8-4: Strict Allowlist & Opt-in) */}
                  <CloudSyncDomainsCard
                    isJa={isJa}
                    isLight={isLight}
                    isSignedIn={shellSyncStatus !== 'signed-out'}
                    cardSurfaceClass={cardSurfaceClass}
                    dividerClass={dividerClass}
                    onClickSound={() => playSound('click')}
                  />

                  {/* Data Reset / Erase Data Card */}
                  <div className={`${cardSurfaceClass} divide-y ${dividerClass}`}>
                    <div className="py-4 px-4 flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-4">
                        <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center shrink-0">
                          <Icon name="Trash2" size={19} />
                        </div>
                        <div>
                          <div className="text-[13px] font-bold tracking-tight text-rose-400">
                            {isJa ? 'データを消去' : 'Erase Data'}
                          </div>
                          <div className="text-[11px] opacity-60 mt-0.5">
                            {configuredPin
                              ? isJa
                                ? 'すべてのアカウント情報・設定・保存データを削除します（実行時にPINの入力が必要です）'
                                : 'Deletes all local account data and settings (requires configured PIN)'
                              : isJa
                              ? 'すべてのアカウント情報・設定・保存データを削除して初期状態に戻します'
                              : 'Deletes all local account data and resets the system'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={openEraseDataModal}
                        className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold transition cursor-pointer shrink-0"
                      >
                        {isJa ? 'データを消去' : 'Erase Data'}
                      </button>
                    </div>
                  </div>
                </>
              ) : accountsSubView === 'profile' ? (
                /* ---------------- USER PROFILE & AVATARS ---------------- */
                <div className="space-y-6">
                  {renderBreadcrumbHeader('ユーザープロファイルとアバター', 'User Profile & Avatar', () => setAccountsSubView('main'))}

                  <form onSubmit={handleSaveAccount} className="space-y-5">
                    <div>
                      <label className="block text-xs font-bold mb-2">
                        {isJa ? 'アバターアイコン選択' : 'Select Avatar Icon'}
                      </label>
                      <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 mb-2.5">
                        {DEFAULT_VECTOR_AVATARS.map((vec) => {
                          const selected = selectedAvatarIcon === vec.id && !customAvatarUrl;
                          return (
                            <button
                              key={vec.id}
                              type="button"
                              onClick={() => {
                                playSound('click');
                                setSelectedAvatarIcon(vec.id);
                                setCustomAvatarUrl(null);
                              }}
                              className={`p-2 rounded-xl flex flex-col items-center justify-center transition cursor-pointer ${
                                selected
                                  ? 'ring-2 ring-[var(--os-accent)] bg-[var(--os-accent)]/15'
                                  : isLight
                                  ? 'bg-slate-200/60 hover:bg-slate-200'
                                  : 'bg-white/5 hover:bg-white/10'
                              }`}
                              title={isJa ? vec.sub : vec.subEn}
                            >
                              <AvatarRenderer avatar={vec.id} size={28} />
                            </button>
                          );
                        })}
                      </div>
                      <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                        {PRESET_AVATARS.map((av) => {
                          const selected = selectedAvatarIcon === av.icon && !customAvatarUrl;
                          return (
                            <button
                              key={av.id}
                              type="button"
                              onClick={() => {
                                playSound('click');
                                setSelectedAvatarIcon(av.icon);
                                setCustomAvatarUrl(null);
                              }}
                              className={`p-2.5 rounded-xl flex flex-col items-center gap-1 transition cursor-pointer ${
                                selected
                                  ? 'border-b-2 border-[var(--os-accent)] bg-[var(--os-accent)]/15 text-[var(--os-accent)] font-bold'
                                  : isLight
                                  ? 'bg-slate-200/60 hover:bg-slate-200'
                                  : 'bg-white/5 hover:bg-white/10'
                              }`}
                              title={av.name}
                            >
                              <Icon name={av.icon} size={20} fluent={false} />
                            </button>
                          );
                        })}
                      </div>

                      <div className="pt-3 flex items-center justify-between">
                        <span className="text-xs opacity-60">
                          {isJa ? 'カスタムプロフィール画像をアップロード' : 'Upload a custom profile photo'}
                        </span>
                        <button
                          type="button"
                          onClick={() => avatarInputRef.current?.click()}
                          className="px-3.5 py-1.5 bg-[var(--os-accent)] text-black text-xs font-bold"
                        >
                          {isJa ? '写真を選択' : 'Choose Photo'}
                        </button>
                        <input
                          ref={avatarInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleCustomAvatarUpload}
                          className="hidden"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold mb-1">
                          {isJa ? '表示名' : 'Display Name'}
                        </label>
                        <input
                          type="text"
                          value={profileName}
                          onChange={(e) => setProfileName(e.target.value)}
                          className={`w-full p-2.5 text-xs border-b outline-none ${
                            isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                          }`}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold mb-1">
                          {isJa ? 'メールアドレス' : 'Email Address'}
                        </label>
                        <input
                          type="email"
                          value={profileEmail}
                          onChange={(e) => setProfileEmail(e.target.value)}
                          className={`w-full p-2.5 text-xs border-b outline-none ${
                            isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                          }`}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        {isJa ? 'アカウント権限グループ' : 'Account Role'}
                      </label>
                      <select
                        value={profileRole}
                        onChange={(e) => setProfileRole(e.target.value as 'Administrator' | 'Developer' | 'Guest')}
                        className={`w-full text-xs p-2.5 border-b outline-none ${
                          isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                        }`}
                      >
                        <option value="Administrator">{isJa ? '管理者' : 'Administrator'}</option>
                        <option value="Developer">{isJa ? '開発者' : 'Developer'}</option>
                        <option value="Guest">{isJa ? 'ゲスト' : 'Guest'}</option>
                      </select>
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      <button
                        type="submit"
                        className="px-4 py-2 bg-[var(--os-accent)] text-black text-xs font-bold shadow hover:brightness-110"
                      >
                        {isJa ? '設定を保存' : 'Save Changes'}
                      </button>
                      {accountSaved && (
                        <span className="text-xs text-emerald-500 font-bold">
                          {isJa ? 'プロファイル情報を更新しました' : 'Profile information updated'}
                        </span>
                      )}
                    </div>
                  </form>
                </div>
              ) : (
                /* ---------------- SECURITY & PIN ---------------- */
                <div className="space-y-6">
                  {renderBreadcrumbHeader('サインインとPINセキュリティ', 'Sign-In & PIN Security', () => setAccountsSubView('main'))}

                  <div className="space-y-4">
                    <div
                      className={`p-3 rounded-xl border text-[11px] leading-relaxed ${
                        isLight
                          ? 'bg-slate-100 border-slate-200 text-slate-700'
                          : 'bg-white/[0.04] border-white/10 text-white/75'
                      }`}
                    >
                      <div className="font-bold mb-0.5">
                        {isJa ? 'アカウント認証とローカルPINの分離について' : 'Account Auth & Device-Local PIN Isolation'}
                      </div>
                      <p className="opacity-80">
                        {isJa
                          ? 'クラウドアカウントのログイン認証は Firebase Authentication が安全に管理しており、OS 側にはパスワードを一切保存しません。画面ロック解除およびデータ消去保護には下の端末ローカル PIN（ソルト付きハッシュ保存・クラウド非同期）をご利用ください。'
                          : 'Cloud sign-in credentials are managed exclusively by Firebase Authentication — GlassiumOS never stores account passwords locally or in Firestore. Use the device-local Security PIN below (salted hash, never synced) for screen lock and erasure protection.'}
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        {isJa ? 'セキュリティPINコード (4〜8桁の数字)' : 'Security PIN (4–8 digits)'}
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={8}
                        value={securityPin}
                        onChange={(e) => setSecurityPin(e.target.value.replace(/[^\d]/g, ''))}
                        placeholder={
                          configuredPin
                            ? isJa
                              ? '設定済み（変更する場合のみ4〜8桁を入力）'
                              : 'Configured (enter 4–8 digits to change)'
                            : isJa
                            ? '未設定（例: 1234）'
                            : 'Not set (e.g. 1234)'
                        }
                        className={`w-full p-2.5 text-xs font-mono rounded-xl border outline-none ${
                          isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-black/40 border-white/15 text-white'
                        }`}
                      />
                      <div className="text-[11px] opacity-55 mt-1">
                        {configuredPin
                          ? isJa
                            ? '現在PINがハッシュ化して保護されています（ロック解除およびデータ消去時に確認されます）'
                            : 'PIN is active and stored as a salted hash for unlock and data erasure.'
                          : isJa
                          ? 'PINを設定すると、ロック解除やデータ消去時にPIN認証が求められます'
                          : 'Set a PIN to protect unlock and data erasure.'}
                      </div>
                    </div>

                    <div className="pt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSaveSecurityPin()}
                        className="px-4 py-2 rounded-xl bg-[var(--os-accent)] text-black text-xs font-bold shadow cursor-pointer"
                      >
                        {isJa ? 'PINを更新' : 'Update PIN'}
                      </button>
                      {configuredPin && (
                        <button
                          type="button"
                          onClick={() => void handleSaveSecurityPin('')}
                          className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                            isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-800' : 'bg-white/10 hover:bg-white/15 text-white'
                          }`}
                        >
                          {isJa ? 'PINを解除' : 'Remove PIN'}
                        </button>
                      )}
                    </div>

                    <div className={`mt-6 pt-5 border-t ${dividerClass} flex flex-wrap items-center justify-between gap-3`}>
                      <div>
                        <div className="text-xs font-bold text-rose-400">
                          {isJa ? 'データの初期化' : 'Data Reset'}
                        </div>
                        <div className="text-[11px] opacity-55 mt-0.5">
                          {isJa
                            ? 'すべてのローカルデータを消去して初期設定からやり直します'
                            : 'Erase all saved local data and restart setup'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={openEraseDataModal}
                        className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold cursor-pointer"
                      >
                        {isJa ? 'データを消去' : 'Erase Data'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Erase Data Confirmation & PIN Verification Modal (Step 8-6 Complete Wipe) */}
              {showEraseModal && (
                <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void executeEraseAllData();
                    }}
                    className={`os-fps-layer w-full max-w-md rounded-[24px] border p-5 space-y-4 shadow-2xl ${
                      isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-slate-900 border-white/15 text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5 text-rose-400 font-bold text-sm">
                        <Icon name="Trash2" size={18} />
                        <span>{isJa ? 'データを消去' : 'Erase All Data'}</span>
                      </div>
                      <button
                        type="button"
                        disabled={eraseRunning}
                        onClick={() => setShowEraseModal(false)}
                        className="w-7 h-7 rounded-lg hover:bg-white/10 flex items-center justify-center opacity-60 hover:opacity-100 disabled:opacity-30 cursor-pointer"
                      >
                        <Icon name="X" size={16} />
                      </button>
                    </div>

                    <p className="text-xs opacity-75 leading-relaxed">
                      {isJa
                        ? '端末内の設定・履歴・保存ファイル・壁紙・ローカル音源・ゲームセーブデータ・キャッシュを完全に消去して初期状態に戻します。この操作は元に戻せません。'
                        : 'All local settings, history, saved files, wallpapers, imported audio, game saves, and caches on this device will be permanently erased. This action cannot be undone.'}
                    </p>

                    {auth.currentUser && (
                      <label
                        className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-xs cursor-pointer select-none transition-colors ${
                          eraseIncludeCloud
                            ? 'bg-rose-500/12 border-rose-400/40'
                            : isLight
                            ? 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                            : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.07]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={eraseRunning}
                          checked={eraseIncludeCloud}
                          onChange={(e) => setEraseIncludeCloud(e.target.checked)}
                          className="mt-0.5 w-4 h-4 accent-rose-500 rounded cursor-pointer shrink-0"
                        />
                        <span className="leading-relaxed">
                          <span className="font-bold block">
                            {isJa
                              ? 'クラウド上のデータも消去する'
                              : 'Also erase synced cloud data'}
                          </span>
                          <span className="opacity-65 text-[11px]">
                            {isJa
                              ? 'チェックしない場合、他端末やクラウド上のデータは保持されます。'
                              : 'If unchecked, your cloud data stays safe for other devices.'}
                          </span>
                        </span>
                      </label>
                    )}

                    {configuredPin && (
                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold">
                          {isJa ? 'PINコードを入力' : 'Enter Security PIN'}
                        </label>
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={8}
                          disabled={eraseRunning}
                          autoFocus
                          value={erasePinInput}
                          onChange={(e) => {
                            setErasePinInput(e.target.value.replace(/[^\d]/g, ''));
                            if (erasePinError) setErasePinError('');
                          }}
                          placeholder="••••"
                          className={`w-full p-2.5 text-sm font-mono tracking-widest rounded-xl border outline-none ${
                            isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-black/50 border-white/20 text-white'
                          }`}
                        />
                        {erasePinError && <div className="text-xs text-rose-400 font-semibold">{erasePinError}</div>}
                      </div>
                    )}

                    {eraseProgressMsg && (
                      <div className="text-xs opacity-80 bg-white/[0.06] border border-white/10 rounded-xl px-3 py-2">
                        {eraseProgressMsg}
                      </div>
                    )}

                    {eraseErrorMsg && (
                      <div className="text-xs text-rose-300 bg-rose-500/12 border border-rose-400/30 rounded-xl px-3 py-2">
                        {eraseErrorMsg}
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-2">
                      <button
                        type="button"
                        disabled={eraseRunning}
                        onClick={() => setShowEraseModal(false)}
                        className={`os-hyper-dock-btn px-4 py-2 rounded-xl text-xs font-semibold disabled:opacity-40 cursor-pointer ${
                          isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-800' : 'bg-white/10 hover:bg-white/15 text-white'
                        }`}
                      >
                        {isJa ? 'キャンセル' : 'Cancel'}
                      </button>
                      <button
                        type="submit"
                        disabled={eraseRunning || (Boolean(configuredPin) && !erasePinInput.trim())}
                        className="os-hyper-dock-btn px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
                      >
                        {eraseRunning
                          ? isJa
                            ? '消去中...'
                            : 'Erasing...'
                          : isJa
                          ? 'データを消去する'
                          : 'Erase Data'}
                      </button>
                    </div>
                  </form>
                </div>
              )}

              <StealthNoticeModal
                open={stealthNoticeOpen}
                mode={pendingStealthMode}
                isJa={isJa}
                isLight={isLight}
                onCancel={() => setStealthNoticeOpen(false)}
                onConfirm={(mode) => {
                  setStealthNoticeOpen(false);
                  setStealthAckVersion((v) => v + 1);
                  runStealthLaunch(mode);
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
    </LayoutGroup>
  );
}
export default SettingsApp;
