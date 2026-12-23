export type AppId =
  | 'explorer'
  | 'browser'
  | 'terminal'
  | 'settings'
  | 'notepad'
  | 'game'
  | 'appstore'
  | 'sysmon'
  | 'calendar'
  | 'synth'
  | 'calculator'
  | 'taskmanager'
  | 'weather'
  | 'clock'
  | 'ai'
  | 'studio'
  | 'retrocade'
  | 'paint'
  | 'pomodoro'
  | 'unitconverter'
  | 'colorpicker'
  | 'passgen'
  | 'qrcode'
  | 'jsonformat'
  | 'regex'
  | 'markdown'
  | 'kanban'
  | 'habit'
  | 'expense'
  | 'bmi'
  | 'worldclock'
  | 'morse'
  | 'base64'
  | 'diff'
  | 'wordcount'
  | 'flashcards'
  | 'whiteboard'
  | 'drumpad'
  | 'tuner'
  | 'minesweeper'
  | 'tictactoe'
  | 'memory'
  | 'typing'
  | 'sudoku'
  | 'periodic'
  | 'dictionary'
  | 'chat'
  | 'entertainment'
  | 'glassblox'
  | 'sysinfo'
  | 'sonicstudio'
  | 'glassexcel'
  | 'glassppt'
  | 'glassnote'
  | 'tsxrunner'
  | 'garageband';

// Custom installed apps use a string ID prefixed with 'custom:' or 'tsx:'
export type WindowAppId = AppId | string;

export interface WindowState {
  id: string;
  appId: WindowAppId;
  title: string;
  icon: string;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  minimized: boolean;
  maximized: boolean;
  closed?: boolean;
  desktopId?: string;
  prevRect?: { x: number; y: number; width: number; height: number };
  payload?: unknown;
}

export interface VirtualDesktop {
  id: string;
  name: string;
}

export interface TaskbarApp {
  appId: AppId;
  label: string;
  icon: string;
}

export const TASKBAR_APPS: TaskbarApp[] = [
  { appId: 'browser', label: 'Browser', icon: 'Globe' },
  { appId: 'chat', label: 'Glassium Chat', icon: 'MessageSquare' },
  { appId: 'synth', label: 'Music', icon: 'Music' },
  { appId: 'notepad', label: 'Editor', icon: 'FileText' },
  { appId: 'terminal', label: 'Terminal', icon: 'SquareTerminal' },
  { appId: 'explorer', label: 'Files', icon: 'FolderOpen' },
  { appId: 'calculator', label: 'Calculator', icon: 'Calculator' },
  { appId: 'settings', label: 'Settings', icon: 'Settings' },
];

export type TaskbarAlign = 'center' | 'left';
export type DesktopIconSize = 'small' | 'medium' | 'large';

export const DESKTOP_ICON_SIZE_PRESETS: Record<
  DesktopIconSize,
  {
    id: DesktopIconSize;
    label: string;
    labelJa: string;
    cellW: number;
    cellH: number;
    boxW: number;
    boxH: number;
    iconPx: number;
    fontClass: string;
  }
> = {
  small: {
    id: 'small',
    label: 'Small',
    labelJa: '小 · コンパクト',
    cellW: 78,
    cellH: 88,
    boxW: 72,
    boxH: 80,
    iconPx: 28,
    fontClass: 'text-[10px]',
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    labelJa: '中 · 標準',
    cellW: 96,
    cellH: 108,
    boxW: 88,
    boxH: 98,
    iconPx: 38,
    fontClass: 'text-[11px]',
  },
  large: {
    id: 'large',
    label: 'Large',
    labelJa: '大 · ワイド',
    cellW: 118,
    cellH: 130,
    boxW: 110,
    boxH: 120,
    iconPx: 48,
    fontClass: 'text-xs',
  },
};

export type ThemeMode =
  | 'dark'
  | 'light'
  | 'dynamic'
  | 'dynamic-dark'
  | 'dynamic-light'
  | 'system'
  | 'sunset-sunrise';

export type AccentColor =
  | 'dynamic'
  | 'cyan'
  | 'blue'
  | 'violet'
  | 'emerald'
  | 'rose'
  | 'amber'
  | (string & {});

export const ACCENT_COLOR_PRESETS: {
  id: AccentColor;
  label: string;
  labelJa: string;
  descJa?: string;
  descEn?: string;
  hex: string;
  rgb: string;
}[] = [
  {
    id: 'dynamic',
    label: 'Dynamic',
    labelJa: '動的',
    descJa: '壁紙の色を連続抽出、またはカラーピッカーで自由指定',
    descEn: 'Continuously samples dominant wallpaper colors or 24-bit custom tint',
    hex: '#38bdf8',
    rgb: '56, 189, 248',
  },
  { id: 'cyan', label: 'Cyan', labelJa: 'シアン', descJa: '透明感ある標準ネオンシアン', descEn: 'Translucent standard neon cyan', hex: '#06b6d4', rgb: '6, 182, 212' },
  { id: 'blue', label: 'Blue', labelJa: 'ブルー', descJa: '鮮やかで知的なコバルトブルー', descEn: 'Vivid cobalt blue', hex: '#3b82f6', rgb: '59, 130, 246' },
  { id: 'violet', label: 'Violet', labelJa: 'バイオレット', descJa: '深みのあるアメジストバイオレット', descEn: 'Deep amethyst violet', hex: '#8b5cf6', rgb: '139, 92, 246' },
  { id: 'emerald', label: 'Emerald', labelJa: 'エメラルド', descJa: '自然で鮮やかなエメラルドグリーン', descEn: 'Fresh vivid emerald green', hex: '#10b981', rgb: '16, 185, 129' },
  { id: 'rose', label: 'Rose', labelJa: 'ローズ', descJa: '華やかなクリムゾンローズ', descEn: 'Vibrant crimson rose', hex: '#f43f5e', rgb: '244, 63, 94' },
  { id: 'amber', label: 'Amber', labelJa: 'アンバー', descJa: '温かみのあるゴールデンアンバー', descEn: 'Warm golden amber', hex: '#f59e0b', rgb: '245, 158, 11' },
];


export type OSLanguage = 'en' | 'ja';

export type ShellMode =
  | 'windows'
  | 'windows11'
  | 'windows10'
  | 'windows8'
  | 'dex'
  | 'chromeos'
  | 'mac'
  | 'ubuntu'
  | 'android'
  | 'ios'
  | 'metro';

export type MobileOSMode = 'glassium-mobile' | 'ios26' | 'android17' | 'hyperos3';

export interface MobileOSModeMeta {
  id: MobileOSMode;
  name: string;
  taglineJa: string;
  taglineEn: string;
  accentHex: string;
  cardGradient: string;
  navStyle: 'gesture-dock' | 'dynamic-island' | 'material-pill' | 'hyper-depth';
}

export const MOBILE_OS_MODES: MobileOSModeMeta[] = [
  {
    id: 'glassium-mobile',
    name: 'Glassium Mobile',
    taglineJa: 'Glasispect UI 2 流体ガラス・フローティングドック・透明コントロールセンター',
    taglineEn: 'Glasispect UI 2 liquid glass, floating dock & translucent control center',
    accentHex: '#38bdf8',
    cardGradient:
      'radial-gradient(circle at 20% 18%, rgba(56,189,248,0.45), transparent 45%), radial-gradient(circle at 82% 82%, rgba(168,85,247,0.38), transparent 48%), linear-gradient(145deg, #06182c 0%, #0b2d4d 52%, #070d1a 100%)',
    navStyle: 'gesture-dock',
  },
  {
    id: 'ios26',
    name: 'iOS 26',
    taglineJa: 'Liquid Glass ホーム・Dynamic Island・スワイプ型コントロールセンター',
    taglineEn: 'Liquid Glass home, Dynamic Island & fluid control center',
    accentHex: '#60a5fa',
    cardGradient:
      'radial-gradient(circle at 28% 20%, rgba(251,146,60,0.42), transparent 46%), radial-gradient(circle at 78% 76%, rgba(96,165,250,0.48), transparent 48%), linear-gradient(150deg, #171530 0%, #2b2250 52%, #0b1022 100%)',
    navStyle: 'dynamic-island',
  },
  {
    id: 'android17',
    name: 'Android 17',
    taglineJa: 'Material 3 Expressive・トナルクイック設定シェード・検索バー＆ドロワー',
    taglineEn: 'Material 3 Expressive tonal quick shade, bottom search & app drawer',
    accentHex: '#a78bfa',
    cardGradient:
      'radial-gradient(circle at 25% 22%, rgba(167,139,250,0.46), transparent 48%), radial-gradient(circle at 80% 78%, rgba(52,211,153,0.36), transparent 48%), linear-gradient(150deg, #171329 0%, #261f47 52%, #0f1722 100%)',
    navStyle: 'material-pill',
  },
  {
    id: 'hyperos3',
    name: 'HyperOS 3',
    taglineJa: 'Alive 深度クロック・スカークルアイコン・分割コントロールセンター',
    taglineEn: 'Alive depth clock, squircle icons & split control center',
    accentHex: '#fb923c',
    cardGradient:
      'radial-gradient(circle at 24% 20%, rgba(251,146,60,0.46), transparent 46%), radial-gradient(circle at 76% 80%, rgba(56,189,248,0.42), transparent 48%), linear-gradient(150deg, #1b1218 0%, #311d24 52%, #0e131d 100%)',
    navStyle: 'hyper-depth',
  },
];

export type WindowsTaskbarStyle = 'modern' | 'classic';
export type DesignEngine = 'liquid-glass' | 'frosted-blur' | 'windows-mica' | 'dark-slate' | 'cyberpunk-neon' | 'miuix-glass';
export type LockScreenStyle = 'hyperos3' | 'miuix' | 'windows-hello' | 'cosmic-liquid';
export type NebulaPreset = 'gargantua' | 'ultraviolet' | 'indigo' | 'cyan-quasar' | 'solar-flare';

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  timestamp: number;
  icon?: string;
  appId?: AppId;
  app?: string;
  time?: string;
  unread?: boolean;
  read?: boolean;
  actionLabel?: string;
  actionPayload?: {
    type: 'set-shell-mode' | 'set-touch-mode' | 'set-ui-style';
    value: string;
  };
}

export interface SnapZone {
  side: 'left' | 'right' | 'top';
  preview: { x: number; y: number; width: number; height: number };
}

export interface SnapLayout {
  id: string;
  label: string;
  zones: { x: number; y: number; width: number; height: number }[];
}

export interface CalendarTask {
  id: string;
  title: string;
  date: string;
  time?: string;
  category: 'system' | 'work' | 'personal';
  completed: boolean;
  priority: 'low' | 'medium' | 'high';
}

export interface UserProfile {
  name: string;
  email?: string;
  avatar: string;
  password?: string;
  pin?: string;
  createdAt?: number;
}

// Pre-configured App Store catalog (100% local, offline)
export interface StoreApp {
  id: string;
  name: string;
  description: string;
  descriptionEn?: string;
  category: 'utilities' | 'games' | 'office' | 'audio';
  icon: string;
  author: string;
  rating: number;
  size: string;
  version: string;
  builtInAppId?: AppId;
  url?: string;
  tsxSource?: string;
  fileName?: string;
}

export const STORE_CATALOG: StoreApp[] = [
  {
    id: 'garageband',
    name: 'GarageBand Studio',
    description: 'マルチトラック録音・打ち込みシーケンサー、本格ピアノ鍵盤、16パッドMPCドラム、ライブループ、EQ/リバーブ/ディレイ/空間音響、WAV書き出しを備えた音楽制作ワークステーション。',
    descriptionEn: 'Music production workstation with multitrack recording, step sequencer, piano keyboard, 16-pad MPC drums, live loops, EQ/FX, and WAV export.',
    category: 'audio',
    icon: 'garageband',
    author: 'Glassium Audio & Creative',
    rating: 5.0,
    size: '8.8 MB',
    version: '5.0 u5',
    builtInAppId: 'garageband',
  },
  {
    id: 'sonicstudio',
    name: 'Glassium Sonic 3D',
    description: 'OS全体の音声に対する立体音響（3D HRTF空間配置・残響・ステレオ拡張）および10バンドEQ・リアルタイムスペクトラム解析スイート。',
    descriptionEn: 'System-wide 3D HRTF spatial audio, reverb, stereo widening, 10-band parametric EQ, and real-time spectrum analyzer suite.',
    category: 'audio',
    icon: 'sonicstudio',
    author: 'Glassium Audio',
    rating: 5.0,
    size: '4.2 MB',
    version: '5.0 u5',
    builtInAppId: 'sonicstudio',
  },
  {
    id: 'glassexcel',
    name: 'Glassium Sheet',
    description: '数式エンジン（SUM/AVERAGE/IF/MAX/MIN/COUNT/VLOOKUP）、セル書式設定、ソート・フィルタ、グラフ可視化、CSV/JSON入出力に対応した本格スプレッドシート。',
    descriptionEn: 'Full spreadsheet app with formula engine (SUM/AVERAGE/IF/MAX/MIN/COUNT/VLOOKUP), cell formatting, sorting, charts, and CSV/JSON import/export.',
    category: 'office',
    icon: 'glassexcel',
    author: 'Glassium Office',
    rating: 4.9,
    size: '5.4 MB',
    version: '5.0 u5',
    builtInAppId: 'glassexcel',
  },
  {
    id: 'glassppt',
    name: 'Glassium Stage',
    description: '自由配置キャンバス（テキスト・図形・統計チャート・画像）、アニメーション効果、スピーカーノート、全画面レーザーポインター発表モードを備えたプレゼン制作アプリ。',
    descriptionEn: 'Presentation studio with freeform canvas (text, shapes, charts, images), animations, speaker notes, and fullscreen presenter mode with laser pointer.',
    category: 'office',
    icon: 'glassppt',
    author: 'Glassium Office',
    rating: 4.9,
    size: '5.8 MB',
    version: '5.0 u5',
    builtInAppId: 'glassppt',
  },
  {
    id: 'glassnote',
    name: 'Glassium Note',
    description: 'ノートブック・セクション・ページ階層管理、リッチブロック編集、ToDoチェックリスト、ペン＆蛍光ペン手書きスケッチキャンバス、タグ検索を備えたデジタルノート。',
    descriptionEn: 'Digital notebook with notebook/section/page hierarchy, rich blocks, to-do checklists, ink sketch canvas, and tag search.',
    category: 'office',
    icon: 'glassnote',
    author: 'Glassium Office',
    rating: 4.9,
    size: '4.6 MB',
    version: '5.0 u5',
    builtInAppId: 'glassnote',
  },
  {
    id: 'tsxrunner',
    name: 'Glassium TSX Studio',
    description: '.tsx / React コンポーネントのコード編集、リアルタイムプレビュー実行、パッケージ化してApp Storeへ公開できる開発スタジオ。',
    descriptionEn: 'Developer studio for editing .tsx/React components, previewing live execution, and publishing apps to the App Store.',
    category: 'utilities',
    icon: 'tsxrunner',
    author: 'Glassium Dev',
    rating: 5.0,
    size: '3.9 MB',
    version: '5.0 u5',
    builtInAppId: 'tsxrunner',
  },
  {
    id: 'calendar',
    name: 'Glassium Calendar',
    description: 'スケジュール管理とタスク登録を行うカレンダーアプリ。',
    descriptionEn: 'Calendar app for managing schedules and tasks.',
    category: 'utilities',
    icon: 'Calendar',
    author: 'Glassium Core',
    rating: 4.8,
    size: '1.8 MB',
    version: '5.0 u5',
    builtInAppId: 'calendar',
  },
  {
    id: 'synth',
    name: 'Glassium Music',
    description: '楽曲検索、プレイリスト取込、同期歌詞・自動翻訳、音質・EQ設定を備えた音楽プレーヤー。',
    descriptionEn: 'Music player with track search, playlist import, synchronized lyrics, translation, and 10-band EQ.',
    category: 'audio',
    icon: 'Music',
    author: 'Glassium Audio',
    rating: 5.0,
    size: '3.1 MB',
    version: '5.0 u5',
    builtInAppId: 'synth',
  },
  {
    id: 'cosmic-maze',
    name: 'Glassium 3D Maze',
    description: '3D迷路ステージをボールを転がしてゴールへ導くパズルゲーム。',
    descriptionEn: '3D tilt-maze puzzle game where you roll a ball to the goal.',
    category: 'games',
    icon: 'Gamepad2',
    author: 'Glassium Games',
    rating: 4.9,
    size: '3.5 MB',
    version: '5.0 u5',
    builtInAppId: 'game',
  },
  {
    id: 'slope-runner',
    name: 'Glassium Slope Runner',
    description: '障害物を避けながらコースを進む3Dランニングゲーム。',
    descriptionEn: 'High-speed 3D endless runner game with obstacle dodging.',
    category: 'games',
    icon: 'Zap',
    author: 'Glassium Games',
    rating: 4.9,
    size: '2.8 MB',
    version: '5.0 u5',
    builtInAppId: 'game',
  },
  {
    id: 'markdown-studio',
    name: 'Glassium Editor',
    description: 'ライブプレビュー付きのMarkdown・テキストエディタ。',
    descriptionEn: 'Markdown and rich text editor with live chart and image preview.',
    category: 'utilities',
    icon: 'PenTool',
    author: 'Glassium Core',
    rating: 4.7,
    size: '1.5 MB',
    version: '5.0 u5',
    builtInAppId: 'notepad',
  },
  {
    id: 'retro-2048',
    name: 'Glassium 2048',
    description: '同じ数字のタイルをスライドして合体させる定番パズルゲーム。',
    descriptionEn: 'Classic sliding tile puzzle game where matching numbers merge.',
    category: 'games',
    icon: 'Grid3x3',
    author: 'Glassium Games',
    rating: 4.8,
    size: '950 KB',
    version: '5.0 u5',
    builtInAppId: 'game',
  },
  {
    id: 'retro-snake',
    name: 'Glassium Snake',
    description: 'アイテムを集めてスコアを伸ばすクラシックなスネークゲーム。',
    descriptionEn: 'Classic arcade snake game where collecting items grows your score.',
    category: 'games',
    icon: 'Sparkles',
    author: 'Glassium Games',
    rating: 4.6,
    size: '800 KB',
    version: '5.0 u5',
    builtInAppId: 'game',
  },
  {
    id: 'weather',
    name: 'Glassium Weather',
    description: '地点検索・地点登録、雨雲レーダーマップ、5分ごとの自動更新に対応した天気予報アプリ。',
    descriptionEn: 'Weather forecast app with city search, saved locations, rain radar map, and 5-minute auto updates.',
    category: 'utilities',
    icon: 'CloudSun',
    author: 'Glassium Core',
    rating: 4.9,
    size: '2.4 MB',
    version: '5.0 u5',
    builtInAppId: 'weather',
  },
  {
    id: 'clock',
    name: 'Glassium Clock',
    description: '世界時計、アラーム、ストップウォッチ、タイマーを備えた時計アプリ。',
    descriptionEn: 'Clock suite with world clock, alarms, stopwatch, and extended timer.',
    category: 'utilities',
    icon: 'Clock',
    author: 'Glassium Core',
    rating: 4.9,
    size: '1.9 MB',
    version: '5.0 u5',
    builtInAppId: 'clock',
  },
  {
    id: 'ai',
    name: 'Glassium AI Assistant',
    description: '質問応答、文章作成補助、OS設定の操作を行えるアシスタントアプリ。',
    descriptionEn: 'AI assistant app for Q&A, writing support, and OS controls.',
    category: 'utilities',
    icon: 'Bot',
    author: 'Glassium Core',
    rating: 5.0,
    size: '4.8 MB',
    version: '5.0 u5',
    builtInAppId: 'ai',
  },
  {
    id: 'entertainment',
    name: 'Glassium Media Hub',
    description: '動画・アニメ・映画の検索と再生を行うメディアプレーヤー。',
    descriptionEn: 'Media hub for browsing and streaming videos, anime, and movies.',
    category: 'utilities',
    icon: 'Tv',
    author: 'Glassium Media',
    rating: 5.0,
    size: '3.4 MB',
    version: '5.0 u5',
    builtInAppId: 'entertainment',
  },
  {
    id: 'glassblox',
    name: 'Glassblox',
    description: 'WebAssembly・WebGPU/WebGL に対応した Roblox クライアント。',
    descriptionEn: 'Roblox client powered by WebAssembly and WebGPU/WebGL.',
    category: 'games',
    icon: 'glassblox',
    author: 'Glassium Games',
    rating: 5.0,
    size: '4.4 MB',
    version: '5.0 u5',
    builtInAppId: 'glassblox',
  },
  {
    id: 'chat',
    name: 'Glassium Chat',
    description: 'テキストチャンネル・WebRTCボイス＆ビデオ通話に対応したリアルタイムクラウドチャット。',
    descriptionEn: 'Real-time cloud chat with text channels and WebRTC voice/video calls.',
    category: 'utilities',
    icon: 'MessageSquare',
    author: 'Glassium Cloud',
    rating: 5.0,
    size: '2.9 MB',
    version: '5.0 u5',
    builtInAppId: 'chat',
  },
  { id: 'paint', name: 'Glassium Paint', description: 'ブラシ・レイヤー・カラーパレット・PNG保存に対応したペイントツール。', descriptionEn: 'Digital painting tool with brushes, layers, palettes, and PNG export.', category: 'utilities', icon: 'Palette', author: 'Glassium Creative', rating: 4.9, size: '1.4 MB', version: '5.0 u5', builtInAppId: 'paint' },
  { id: 'pomodoro', name: 'Glassium Pomodoro', description: '25分作業＋5分休憩のサイクルで集中を支援するタイマー。', descriptionEn: 'Focus timer using 25-minute work and 5-minute break cycles.', category: 'utilities', icon: 'Clock', author: 'Glassium Core', rating: 4.9, size: '920 KB', version: '5.0 u5', builtInAppId: 'pomodoro' },
  { id: 'unitconverter', name: 'Glassium Converter', description: '長さ、重さ、温度、データ容量の単位を相互変換するツール。', descriptionEn: 'Unit converter for length, mass, temperature, and data size.', category: 'utilities', icon: 'SlidersHorizontal', author: 'Glassium Tools', rating: 4.8, size: '880 KB', version: '5.0 u5', builtInAppId: 'unitconverter' },
  { id: 'colorpicker', name: 'Glassium Color Picker', description: 'RGB / HSL / HEX カラーコードの作成とパレット管理ツール。', descriptionEn: 'Color studio for creating RGB, HSL, and HEX codes and palettes.', category: 'utilities', icon: 'Palette', author: 'Glassium Creative', rating: 4.9, size: '1.1 MB', version: '5.0 u5', builtInAppId: 'colorpicker' },
  { id: 'passgen', name: 'Glassium PassGen', description: '文字種や長さを指定して安全なパスワードを生成するツール。', descriptionEn: 'Secure password generator with customizable length and character sets.', category: 'utilities', icon: 'Key', author: 'Glassium Security', rating: 4.9, size: '750 KB', version: '5.0 u5', builtInAppId: 'passgen' },
  { id: 'qrcode', name: 'Glassium QR Maker', description: 'URLやテキストからQRコードを生成するツール。', descriptionEn: 'Generate QR codes from URLs or plain text.', category: 'utilities', icon: 'Grid3x3', author: 'Glassium Tools', rating: 4.8, size: '990 KB', version: '5.0 u5', builtInAppId: 'qrcode' },
  { id: 'jsonformat', name: 'Glassium JSON Tool', description: 'JSONデータの整形・構文チェック・圧縮ツール。', descriptionEn: 'Format, validate, and minify JSON data.', category: 'utilities', icon: 'Code2', author: 'Glassium Dev', rating: 4.9, size: '840 KB', version: '5.0 u5', builtInAppId: 'jsonformat' },
  { id: 'regex', name: 'Glassium Regex Tester', description: '正規表現のパターンマッチをリアルタイムに確認するツール。', descriptionEn: 'Real-time regular expression pattern tester.', category: 'utilities', icon: 'Search', author: 'Glassium Dev', rating: 4.8, size: '910 KB', version: '5.0 u5', builtInAppId: 'regex' },
  { id: 'markdown', name: 'Glassium Markdown', description: '左右分割画面でリアルタイムプレビューできるMarkdownリーダー。', descriptionEn: 'Split-screen Markdown reader with live preview.', category: 'utilities', icon: 'FileText', author: 'Glassium Office', rating: 4.9, size: '1.2 MB', version: '5.0 u5', builtInAppId: 'markdown' },
  { id: 'kanban', name: 'Glassium Kanban', description: '未着手・進行中・完了の3列でタスクを整理するカンバンボード。', descriptionEn: 'Three-column Kanban board to organize To-Do, Doing, and Done tasks.', category: 'office', icon: 'LayoutGrid', author: 'Glassium Office', rating: 5.0, size: '1.6 MB', version: '5.0 u5', builtInAppId: 'kanban' },
  { id: 'habit', name: 'Glassium Habit', description: '日々の習慣や目標の達成状況を記録するトラッカー。', descriptionEn: 'Daily habit and goal progress tracker.', category: 'utilities', icon: 'CheckCircle2', author: 'Glassium Life', rating: 4.8, size: '1.1 MB', version: '5.0 u5', builtInAppId: 'habit' },
  { id: 'expense', name: 'Glassium Ledger', description: '収支の記録と集計を行うシンプルな家計簿ツール。', descriptionEn: 'Simple income and expense ledger.', category: 'office', icon: 'Calculator', author: 'Glassium Office', rating: 4.9, size: '1.3 MB', version: '5.0 u5', builtInAppId: 'expense' },
  { id: 'bmi', name: 'Glassium BMI Calc', description: '身長と体重からBMIと適正体重を計算するツール。', descriptionEn: 'Calculate BMI and healthy target weight from height and weight.', category: 'utilities', icon: 'Activity', author: 'Glassium Health', rating: 4.7, size: '820 KB', version: '5.0 u5', builtInAppId: 'bmi' },
  { id: 'worldclock', name: 'Glassium World Clock', description: '主要都市の現在時刻を一覧表示する世界時計。', descriptionEn: 'World clock displaying current local times across major cities.', category: 'utilities', icon: 'Globe', author: 'Glassium Core', rating: 4.9, size: '1.0 MB', version: '5.0 u5', builtInAppId: 'worldclock' },
  { id: 'morse', name: 'Glassium Morse', description: 'テキストとモールス信号を相互変換するツール。', descriptionEn: 'Convert between plain text and Morse code.', category: 'utilities', icon: 'Zap', author: 'Glassium Tools', rating: 4.7, size: '780 KB', version: '5.0 u5', builtInAppId: 'morse' },
  { id: 'base64', name: 'Glassium Base64', description: '文字列のBase64およびURLエンコード・デコードツール。', descriptionEn: 'Encode and decode strings with Base64 and URL encoding.', category: 'utilities', icon: 'Code2', author: 'Glassium Dev', rating: 4.8, size: '790 KB', version: '5.0 u5', builtInAppId: 'base64' },
  { id: 'diff', name: 'Glassium Diff', description: '2つのテキストを行単位で比較して差分を表示するツール。', descriptionEn: 'Compare two text blocks line by line to inspect differences.', category: 'utilities', icon: 'Layers', author: 'Glassium Dev', rating: 4.8, size: '940 KB', version: '5.0 u5', builtInAppId: 'diff' },
  { id: 'wordcount', name: 'Glassium WordCount', description: '文字数、単語数、行数をリアルタイムに集計するツール。', descriptionEn: 'Real-time character, word, and line counter.', category: 'utilities', icon: 'FileText', author: 'Glassium Office', rating: 4.9, size: '720 KB', version: '5.0 u5', builtInAppId: 'wordcount' },
  { id: 'flashcards', name: 'Glassium Flashcards', description: '表裏の暗記カードを作成して学習できるツール。', descriptionEn: 'Create and review two-sided study flashcards.', category: 'utilities', icon: 'BookOpen', author: 'Glassium Study', rating: 4.9, size: '1.1 MB', version: '5.0 u5', builtInAppId: 'flashcards' },
  { id: 'whiteboard', name: 'Glassium Idea Board', description: '付箋カードを並べてアイデアを整理するボード。', descriptionEn: 'Sticky-note board for brainstorming and organizing ideas.', category: 'office', icon: 'PenTool', author: 'Glassium Office', rating: 4.8, size: '1.2 MB', version: '5.0 u5', builtInAppId: 'whiteboard' },
  { id: 'drumpad', name: 'Glassium Drum Pad', description: 'Web Audioシンセサイザーによる9パッドのドラムマシン。', descriptionEn: '9-pad Web Audio drum synthesizer.', category: 'audio', icon: 'Music', author: 'Glassium Audio', rating: 5.0, size: '1.8 MB', version: '5.0 u5', builtInAppId: 'drumpad' },
  { id: 'tuner', name: 'Glassium Tone Gen', description: '指定した周波数（80Hz〜1200Hz）のテストトーンを再生するツール。', descriptionEn: 'Play precision reference tones from 80Hz to 1200Hz.', category: 'audio', icon: 'Volume2', author: 'Glassium Audio', rating: 4.8, size: '960 KB', version: '5.0 u5', builtInAppId: 'tuner' },
  { id: 'minesweeper', name: 'Glassium Minesweeper', description: '地雷の位置を推理してマスを開けるマインスイーパー。', descriptionEn: 'Classic Minesweeper puzzle game.', category: 'games', icon: 'Gamepad2', author: 'Glassium Games', rating: 4.9, size: '1.1 MB', version: '5.0 u5', builtInAppId: 'minesweeper' },
  { id: 'tictactoe', name: 'Glassium Tic-Tac-Toe', description: 'CPUまたは2人で対戦できる三目並べゲーム。', descriptionEn: 'Tic-Tac-Toe supporting CPU or 2-player local matches.', category: 'games', icon: 'Grid3x3', author: 'Glassium Games', rating: 4.8, size: '740 KB', version: '5.0 u5', builtInAppId: 'tictactoe' },
  { id: 'memory', name: 'Glassium Memory Match', description: 'カードをめくって同じ絵柄を揃える神経衰弱ゲーム。', descriptionEn: 'Flip cards to match pairs in this memory puzzle.', category: 'games', icon: 'Sparkles', author: 'Glassium Games', rating: 4.9, size: '950 KB', version: '5.0 u5', builtInAppId: 'memory' },
  { id: 'typing', name: 'Glassium Typing', description: '入力速度（WPM）と正確性を測定するタイピング練習ゲーム。', descriptionEn: 'Typing practice game measuring WPM speed and accuracy.', category: 'games', icon: 'SquareTerminal', author: 'Glassium Games', rating: 4.9, size: '1.2 MB', version: '5.0 u5', builtInAppId: 'typing' },
  { id: 'sudoku', name: 'Glassium Sudoku', description: '縦・横・ブロックで数字を揃えるナンバープレースパズル。', descriptionEn: 'Classic 9x9 Sudoku logic puzzle.', category: 'games', icon: 'Grid3x3', author: 'Glassium Games', rating: 4.8, size: '890 KB', version: '5.0 u5', builtInAppId: 'sudoku' },
  { id: 'periodic', name: 'Glassium Elements', description: '元素記号・原子番号・性質を確認できる元素周期表。', descriptionEn: 'Interactive periodic table with element symbols and atomic details.', category: 'utilities', icon: 'Sparkles', author: 'Glassium Science', rating: 5.0, size: '1.5 MB', version: '5.0 u5', builtInAppId: 'periodic' },
  { id: 'dictionary', name: 'Glassium Lexicon', description: 'IT・ソフトウェア用語を検索できる用語辞典。', descriptionEn: 'Searchable dictionary of IT and software terms.', category: 'utilities', icon: 'BookOpen', author: 'Glassium Study', rating: 4.8, size: '1.3 MB', version: '5.0 u5', builtInAppId: 'dictionary' },
  { id: 'sysinfo', name: 'Glassium Diagnostics', description: '画面解像度やブラウザ実行環境を確認するシステム情報ツール。', descriptionEn: 'Inspect display resolution and browser runtime details.', category: 'utilities', icon: 'Cpu', author: 'Glassium Core', rating: 4.9, size: '900 KB', version: '5.0 u5', builtInAppId: 'sysinfo' },
];

export interface InstalledApp {
  id: string;          // unique install ID
  appId: string;       // window app ID
  name: string;
  icon: string;
  description: string;
  author: string;
  category: 'utilities' | 'games' | 'office' | 'audio';
  installedAt: number;
  isCustom?: boolean;
  builtInAppId?: AppId;
  url?: string;
  tsxSource?: string;
  fileName?: string;
}

export interface StoreTheme {
  id: string;
  name: string;
  nameJa: string;
  description: string;
  descriptionJa: string;
  author: string;
  category: 'retro' | 'modern' | 'minimal' | 'cyber' | 'nature';
  rating: number;
  downloads: string;
  version: string;
  size: string;
  badge: string;
  previewGradient: string;
  accentColor: string;
  config: {
    shellMode: ShellMode;
    designEngine: DesignEngine;
    wallpaper: 'bing' | 'dynamic-world' | 'live2d' | 'golden-sparkle' | 'space' | 'aurora' | 'sunset' | 'ocean' | 'forest' | 'cosmic' | 'bloom' | 'shader';
    theme: 'dark' | 'light';
    blurAmount?: number;
    cornerRadius?: number;
    transparency?: number;
    accentColor?: string;
  };
}

export const STORE_THEMES: StoreTheme[] = [
  {
    id: 'win10-fluent',
    name: 'Windows 10 Fluent Dark',
    nameJa: 'Windows 10 フルエント・ダーク',
    description: 'Flat sleek dark taskbar, live tiles matrix Start menu, Cortana search pill, and crisp high-contrast window frames.',
    descriptionJa: 'フラットな黒のタスクバー、ライブタイル搭載スタートメニュー、Cortana検索バー、洗練されたダークテーマ。',
    author: 'Redmond Studios',
    category: 'modern',
    rating: 4.9,
    downloads: '2.1M',
    version: '22H2',
    size: '3.6 MB',
    badge: 'Popular',
    previewGradient: 'from-zinc-950 via-slate-900 to-sky-700',
    accentColor: '#0284c7',
    config: {
      shellMode: 'windows10',
      designEngine: 'dark-slate',
      wallpaper: 'bloom',
      theme: 'dark',
      blurAmount: 12,
      cornerRadius: 4,
      transparency: 18,
      accentColor: '#0284c7',
    },
  },
  {
    id: 'win11-mica',
    name: 'Windows 11 Mica Pro',
    nameJa: 'Windows 11 マイカ・プロ',
    description: 'Centered fluent taskbar, floating rounded Mica start surface, subtle glass refractions, and fluid tactile physics.',
    descriptionJa: 'センター配置のタスクバー、角丸フローティングスタート、マイカガラスの屈折と洗練されたモダンUI。',
    author: 'Liquid Systems',
    category: 'modern',
    rating: 5.0,
    downloads: '3.4M',
    version: '23H2',
    size: '6.1 MB',
    badge: 'Flagship',
    previewGradient: 'from-blue-950 via-indigo-950 to-cyan-800',
    accentColor: '#38bdf8',
    config: {
      shellMode: 'windows',
      designEngine: 'windows-mica',
      wallpaper: 'live2d',
      theme: 'dark',
      blurAmount: 20,
      cornerRadius: 14,
      transparency: 22,
      accentColor: '#38bdf8',
    },
  },
  {
    id: 'win8-metro',
    name: 'Windows 8 Metro Live Tiles',
    nameJa: 'Windows 8 メトロ・ライブタイル',
    description: 'Full-screen animated dynamic tiles, gesture-optimized touch navigation, high-speed app switching, and bold typography.',
    descriptionJa: '全画面で動くアニメーションライブタイル、タッチ操作に特化したジェスチャーUIと大胆なタイポグラフィ。',
    author: 'Metro Interactive',
    category: 'retro',
    rating: 4.7,
    downloads: '750K',
    version: '8.1',
    size: '3.1 MB',
    badge: 'Touch Optimized',
    previewGradient: 'from-teal-950 via-emerald-900 to-cyan-700',
    accentColor: '#06b6d4',
    config: {
      shellMode: 'windows8',
      designEngine: 'dark-slate',
      wallpaper: 'ocean',
      theme: 'dark',
      blurAmount: 8,
      cornerRadius: 2,
      transparency: 10,
      accentColor: '#06b6d4',
    },
  },
  {
    id: 'samsung-dex',
    name: 'Samsung DeX Desktop Pro',
    nameJa: 'Samsung DeX デスクトップ・プロ',
    description: 'Flagship Galaxy multi-window workstation shell with expandable App Drawer, status pill tray, and mobile productivity bar.',
    descriptionJa: 'GalaxyのマルチウィンドウPC体験。アプリドロワー、ステータスピル、モバイルとPCが融合した高生産性バー。',
    author: 'Galaxy Ecosystem',
    category: 'modern',
    rating: 4.8,
    downloads: '1.2M',
    version: 'DeX 5.0',
    size: '4.8 MB',
    badge: 'Productivity',
    previewGradient: 'from-blue-950 via-slate-900 to-indigo-700',
    accentColor: '#3b82f6',
    config: {
      shellMode: 'dex',
      designEngine: 'liquid-glass',
      wallpaper: 'sunset',
      theme: 'dark',
      blurAmount: 16,
      cornerRadius: 12,
      transparency: 25,
      accentColor: '#3b82f6',
    },
  },
  {
    id: 'chromeos-m3',
    name: 'ChromeOS Material You',
    nameJa: 'ChromeOS マテリアル・ユー',
    description: 'Material 3 pill shelf, Everything search button, pastel ambient widgets, quick status tray, and cloud-native speed.',
    descriptionJa: 'Material 3のピルシェルフ、Everythingボタン、パステル調ウィジェットと軽快なクラウドUI。',
    author: 'Chromium Design',
    category: 'minimal',
    rating: 4.7,
    downloads: '890K',
    version: 'M120',
    size: '3.3 MB',
    badge: 'Material 3',
    previewGradient: 'from-violet-950 via-purple-900 to-sky-700',
    accentColor: '#8b5cf6',
    config: {
      shellMode: 'chromeos',
      designEngine: 'frosted-blur',
      wallpaper: 'bloom',
      theme: 'dark',
      blurAmount: 14,
      cornerRadius: 16,
      transparency: 24,
      accentColor: '#8b5cf6',
    },
  },
  {
    id: 'macos-sonoma',
    name: 'macOS Sonoma Liquid Aqua',
    nameJa: 'macOS ソノマ・リキッドアクア',
    description: 'Reflective frosted glass Dock with bounce animations, top system status menu bar, and candy-colored window controls.',
    descriptionJa: '跳ねるフロストガラスDock、トップメニューバー、赤黄緑のキャンディウィンドウボタン。',
    author: 'Cupertino Design Guild',
    category: 'minimal',
    rating: 4.9,
    downloads: '2.8M',
    version: '14.4',
    size: '5.2 MB',
    badge: 'Aqua Glass',
    previewGradient: 'from-pink-950 via-rose-900 to-purple-800',
    accentColor: '#f43f5e',
    config: {
      shellMode: 'mac',
      designEngine: 'liquid-glass',
      wallpaper: 'sunset',
      theme: 'dark',
      blurAmount: 22,
      cornerRadius: 18,
      transparency: 26,
      accentColor: '#f43f5e',
    },
  },
  {
    id: 'cyberpunk-singularity',
    name: 'Cyberpunk 2077 Singularity',
    nameJa: 'サイバーパンク・シンギュラリティ',
    description: 'High-tech neon cyan and toxic green HUD overlays, dark carbon textures, and 3D Raymarching Einstein Ring black hole canvas.',
    descriptionJa: '高輝度ネオンHUD、ダークカーボン質感、アインシュタインリング3Dブラックホールシェーダーが連動。',
    author: 'NightCity Netrunner',
    category: 'cyber',
    rating: 5.0,
    downloads: '1.9M',
    version: '2.077',
    size: '7.5 MB',
    badge: 'Neon 3D',
    previewGradient: 'from-black via-emerald-950 to-cyan-900',
    accentColor: '#10b981',
    config: {
      shellMode: 'windows',
      designEngine: 'cyberpunk-neon',
      wallpaper: 'shader',
      theme: 'dark',
      blurAmount: 16,
      cornerRadius: 4,
      transparency: 30,
      accentColor: '#10b981',
    },
  },
  {
    id: 'sakura-vaporwave',
    name: 'Tokyo Sakura 80s Vaporwave',
    nameJa: '東京 夜桜ヴェイパーウェイヴ',
    description: 'Dreamy pastel magenta and lavender neon gradients, retro wireframes, aesthetic Japanese typography, and lo-fi vibes.',
    descriptionJa: 'マゼンタとラベンダーの夢想的グラデーション、レトロワイヤーフレームとローファイな美学。',
    author: 'Synthwave Society',
    category: 'nature',
    rating: 4.8,
    downloads: '640K',
    version: '1.8.4',
    size: '4.0 MB',
    badge: 'Aesthetic',
    previewGradient: 'from-fuchsia-950 via-purple-900 to-rose-700',
    accentColor: '#ec4899',
    config: {
      shellMode: 'windows10',
      designEngine: 'liquid-glass',
      wallpaper: 'bloom',
      theme: 'dark',
      blurAmount: 20,
      cornerRadius: 12,
      transparency: 24,
      accentColor: '#ec4899',
    },
  },
  {
    id: 'ubuntu-lunar',
    name: 'Ubuntu Linux Cosmic Yaru',
    nameJa: 'Ubuntu Linux コスミック・ヤル',
    description: 'Aubergine and warm orange accents, permanent left application dock launcher, clean status bar, and open-source spirit.',
    descriptionJa: 'オーバージンとオレンジの温かいアクセント、左側の常駐ランチャードック、オープンソースの自由な操作性。',
    author: 'Canonical Community',
    category: 'modern',
    rating: 4.8,
    downloads: '1.1M',
    version: '24.04 LTS',
    size: '3.8 MB',
    badge: 'Linux',
    previewGradient: 'from-amber-950 via-orange-950 to-purple-950',
    accentColor: '#f97316',
    config: {
      shellMode: 'ubuntu',
      designEngine: 'dark-slate',
      wallpaper: 'aurora',
      theme: 'dark',
      blurAmount: 10,
      cornerRadius: 8,
      transparency: 16,
      accentColor: '#ea580c',
    },
  },
  {
    id: 'gargantua-oled',
    name: 'Gargantua Deep Space OLED',
    nameJa: '宇宙ガルガンチュア OLED ピュアブラック',
    description: 'Pure OLED #000000 blacks, high-contrast violet nebula accents, and cinematic 60fps black hole accretion disk.',
    descriptionJa: '完全な漆黒OLEDブラック、高コントラストな紫の星雲、シネマティックな降着円盤3Dシェーダー。',
    author: 'Astrophysics Lab',
    category: 'cyber',
    rating: 5.0,
    downloads: '2.5M',
    version: '3.0.0',
    size: '6.8 MB',
    badge: 'OLED Master',
    previewGradient: 'from-black via-zinc-950 to-violet-950',
    accentColor: '#a855f7',
    config: {
      shellMode: 'windows',
      designEngine: 'liquid-glass',
      wallpaper: 'space',
      theme: 'dark',
      blurAmount: 24,
      cornerRadius: 16,
      transparency: 32,
      accentColor: '#a855f7',
    },
  },
  {
    id: 'hyperos-miuix',
    name: 'HyperOS 3 & MIUIx Flagship',
    nameJa: 'HyperOS 3 & MIUIx フラッグシップ',
    description: 'Next-gen fluid hyper-glass, depth effect lock screen clock, squircle icons, smart control center, and rapid touch response.',
    descriptionJa: '次世代ハイパーガラスUI、立体感ある深度時計ロック画面、スクワークルアイコン、洗練されたコントロールセンター。',
    author: 'Xiaomi Design Lab',
    category: 'modern',
    rating: 5.0,
    downloads: '3.8M',
    version: '3.0.4',
    size: '5.6 MB',
    badge: 'HyperOS 3',
    previewGradient: 'from-zinc-950 via-orange-950 to-amber-700',
    accentColor: '#f97316',
    config: {
      shellMode: 'windows',
      designEngine: 'miuix-glass',
      wallpaper: 'bloom',
      theme: 'dark',
      blurAmount: 22,
      cornerRadius: 18,
      transparency: 28,
      accentColor: '#f97316',
    },
  },
];

// -------------------------------------------------------------------------
// UI Styles (8 Styles: 3 Fun/Meme + 5 Authentic Researched OS Systems)
// -------------------------------------------------------------------------
export type UIStyle =
  | 'glasispect2-glass'
  | 'glasispect2-material'
  | 'glassium'
  | 'glasispect-genui'
  | 'macos'
  | 'one-ui'
  | 'miui'
  | 'material3'
  | 'the-ai'
  | 'nyan-cat'
  | 'meme';

export interface UIStyleInfo {
  id: UIStyle;
  name: string; // Simple name
  sub: string;
  category: 'fun' | 'authentic';
  accent: string;
  badge: string;
  previewGradient: string;
  description: string;
  descriptionEn?: string;
}

export const UI_STYLES: UIStyleInfo[] = [
  {
    id: 'glasispect2-glass',
    name: 'Glasispect UI 2: Glass',
    sub: 'Optical Prism & Full Liquid Glass · OS 6',
    category: 'authentic',
    accent: '#38bdf8',
    badge: 'UI 2: Glass',
    previewGradient: 'linear-gradient(135deg, rgba(56,189,248,0.88), rgba(129,140,248,0.82), rgba(244,114,182,0.72))',
    description: '高透明流体ガラスウィンドウ、SVG屈折レンズ、プリズム色収差光沢、およびAltキー透過レンズ（Glass Lens）を搭載した専用ガラスUIモード。',
    descriptionEn: 'Dedicated refractive Liquid Glass UI mode with translucent optical windows, prism edges, and Alt-key Glass Lens.',
  },
  {
    id: 'glasispect2-material',
    name: 'Glasispect UI 2: Material',
    sub: 'Ruby & Diamond Gems · Leather · Metal · Stone',
    category: 'authentic',
    accent: '#e11d48',
    badge: 'OS 6 Pro',
    previewGradient: 'linear-gradient(135deg, #4c0519 0%, #be123c 48%, #e0f2fe 100%)',
    description: 'ルビー＆ダイヤモンド二大宝石の多面体光学屈折をはじめ、本革・ヘアライン金属・彫刻玄武岩など全13種PBR質感、物理音響、4辺配置＆Smart HideをドックとフローティングUI中心に統合。',
    descriptionEn: 'Dual flagship Ruby & Diamond multi-facet gem optics plus leather, brushed metal, carved stone & 13 PBR surfaces on Dock and floating panels with acoustics, 4-edge placement, and Smart Hide.',
  },
  {
    id: 'glassium',
    name: 'Glasispect UI（初代）',
    sub: 'Solid Window + Sidebar Liquid Glass · 1st Gen',
    category: 'authentic',
    accent: '#06b6d4',
    badge: '1st Gen',
    previewGradient: 'linear-gradient(135deg, rgba(6,182,212,0.85), rgba(59,130,246,0.8), rgba(15,23,42,0.9))',
    description: '初代 Glasispect UI。視認性の高いソリッドウィンドウに、サイドバー・左ドック・上中央ピルのみすりガラスを融合した標準UI。',
    descriptionEn: 'First-generation Glasispect UI combining crisp solid windows with frosted Liquid Glass sidebars, left dock, and top-center pills.',
  },
  {
    id: 'glasispect-genui',
    name: 'Glasispect UI: Generative',
    sub: '1st-Gen Solid Base + Live json-render Desktop Canvas',
    category: 'authentic',
    accent: '#0ea5e9',
    badge: 'GenUI',
    previewGradient: 'linear-gradient(135deg, rgba(14,165,233,0.86), rgba(6,182,212,0.72), rgba(15,23,42,0.92))',
    description: '初代 Glasispect UI（ソリッドウィンドウ＋すりガラスサイドバー＆左ドック）をベースに、vercel-labs/json-render 駆動の Generative UI キャンバスをデスクトップ直結で統合した専用UIモード。',
    descriptionEn: 'Built on 1st-Gen Glasispect UI (solid windows + frosted sidebars & left dock), adding a live desktop Generative UI canvas powered by vercel-labs/json-render.',
  },
  {
    id: 'macos',
    name: 'macOS',
    sub: 'Human Interface',
    category: 'authentic',
    accent: '#3b82f6',
    badge: 'Apple HIG',
    previewGradient: 'linear-gradient(135deg, #1e3a8a, #3b82f6, #60a5fa)',
    description: 'Human Interface Guidelines準拠。フロストすりガラス、3色トラフィックライト、洗練されたフォント。',
  },
  {
    id: 'one-ui',
    name: 'One UI',
    sub: 'Reachability Comfort',
    category: 'authentic',
    accent: '#2563eb',
    badge: 'Samsung',
    previewGradient: 'linear-gradient(135deg, #1d4ed8, #0ea5e9, #38bdf8)',
    description: '上下分割の操作エリア配置（Comfort Curve）。親指の届く下部インタラクションと大きな丸みスクワークル。',
  },
  {
    id: 'miui',
    name: 'MIUI',
    sub: 'Alive Aesthetics',
    category: 'authentic',
    accent: '#f97316',
    badge: 'Alive / HyperOS',
    previewGradient: 'linear-gradient(135deg, #ea580c, #f97316, #fb923c)',
    description: '超楕円（n=3 スーパーエリプス）による有機的な丸み。生命感あるリアルタイム光線と流体トランジション。',
  },
  {
    id: 'material3',
    name: 'Material 3',
    sub: 'Material You',
    category: 'authentic',
    accent: '#8b5cf6',
    badge: 'Google M3',
    previewGradient: 'linear-gradient(135deg, #6d28d9, #8b5cf6, #c084fc)',
    description: 'トーン別カラーシステム、完全角丸ピル形状のナビゲーション＆ボタン、柔らかな階層サーフェス。',
  },
  {
    id: 'the-ai',
    name: 'The AI',
    sub: 'Neural Matrix',
    category: 'fun',
    accent: '#10b981',
    badge: 'Cyber Sci-Fi',
    previewGradient: 'linear-gradient(135deg, #022c22, #059669, #34d399)',
    description: 'サイバーネティックAIターミナル。ネオングリーンの走査線、モノスペースプロンプト、AIパルス光。',
  },
  {
    id: 'nyan-cat',
    name: 'Nyan Cat',
    sub: 'Rainbow Pixel',
    category: 'fun',
    accent: '#ec4899',
    badge: 'Arcade Pop',
    previewGradient: 'linear-gradient(135deg, #f43f5e, #fb923c, #facc15, #4ade80, #38bdf8, #a855f7)',
    description: '虹の軌跡と8ビットピクセルスター。ポップタルトの甘いパステルカラーとレトロゲームサウンド。',
  },
  {
    id: 'meme',
    name: 'Meme',
    sub: 'Much OS, Very Fast',
    category: 'fun',
    accent: '#eab308',
    badge: 'Doge Web',
    previewGradient: 'linear-gradient(135deg, #ca8a04, #eab308, #fde047)',
    description: 'Doge・コミック・カオスな楽しさ全開のミームモード。ゴールドのバッジとユーモア溢れるアラート。',
  },
];

// Sleep Screen Customization Types
export type SleepClockStyle = 'depth' | 'analog' | 'minimal' | 'vertical' | 'cyber';
export type SleepBackground = 'aurora' | 'void' | 'matrix' | 'galaxy' | 'retro' | 'wallpaper';
export type ClockPosition = 'center' | 'top' | 'bottom';

export const APP_LOCALIZED_TITLES: Record<AppId, { en: string; ja: string }> = {
  explorer: { en: 'Files', ja: 'ファイル' },
  browser: { en: 'Browser', ja: 'ブラウザ' },
  terminal: { en: 'Terminal', ja: 'ターミナル' },
  settings: { en: 'Settings', ja: '設定' },
  notepad: { en: 'Editor', ja: 'エディタ' },
  game: { en: 'Arcade Games', ja: 'ゲーム' },
  appstore: { en: 'App Store', ja: 'アプリストア' },
  calculator: { en: 'Calculator', ja: '電卓' },
  taskmanager: { en: 'Task Manager', ja: 'タスクマネージャー' },
  sysmon: { en: 'System Monitor', ja: 'システムモニター' },
  calendar: { en: 'Calendar', ja: 'カレンダー' },
  synth: { en: 'Music', ja: 'ミュージック' },
  chat: { en: 'Glassium Chat', ja: 'Glassium チャット' },
  entertainment: { en: 'Entertainment', ja: 'エンターテインメント' },
  glassblox: { en: 'Glassblox', ja: 'Glassblox' },
  weather: { en: 'Weather', ja: '天気' },
  clock: { en: 'Clock', ja: '時計' },
  ai: { en: 'AI Assistant', ja: 'AI アシスタント' },
  studio: { en: 'Glassium Studio', ja: 'Glassium スタジオ' },
  retrocade: { en: 'RetroCade', ja: 'レトロゲーム' },
  paint: { en: 'Spect Studio', ja: 'お絵かきスタジオ' },
  pomodoro: { en: 'Pomodoro Timer', ja: '集中タイマー' },
  unitconverter: { en: 'Unit Converter', ja: '単位変換' },
  colorpicker: { en: 'Color Studio', ja: 'カラーピッカー' },
  passgen: { en: 'Password Generator', ja: 'パスワード生成' },
  qrcode: { en: 'QR Matrix Studio', ja: 'QRコード作成' },
  jsonformat: { en: 'JSON Formatter', ja: 'JSON整形' },
  regex: { en: 'Regex Tester', ja: '正規表現テスト' },
  markdown: { en: 'Markdown Reader', ja: 'Markdownビューア' },
  kanban: { en: 'Kanban Board', ja: 'カンバン管理' },
  habit: { en: 'Habit Tracker', ja: '習慣トラッカー' },
  expense: { en: 'Expense Ledger', ja: '家計簿・収支' },
  bmi: { en: 'Health & BMI', ja: '健康・BMI計算' },
  worldclock: { en: 'World Clock Hub', ja: '世界時計' },
  morse: { en: 'Morse & Cipher', ja: 'モールス変換' },
  base64: { en: 'Base64 & URL Tool', ja: 'エンコーダー' },
  diff: { en: 'Text Diff Viewer', ja: '差分比較' },
  wordcount: { en: 'Word Analyzer', ja: '文字数カウント' },
  flashcards: { en: 'Flashcards Deck', ja: '暗記カード' },
  whiteboard: { en: 'Idea Board', ja: 'アイデア付箋' },
  drumpad: { en: '808 Drum Pad', ja: 'ドラムパッド' },
  tuner: { en: 'Frequency Synth', ja: '周波数ジェネレータ' },
  minesweeper: { en: 'Cyber Minesweeper', ja: 'マインスイーパー' },
  tictactoe: { en: 'Tic-Tac-Toe AI', ja: '三目並べ' },
  memory: { en: 'Memory Match', ja: '神経衰弱' },
  typing: { en: 'Typing Trainer', ja: 'タイピング練習' },
  sudoku: { en: 'Mini Sudoku', ja: 'ナンプレパズル' },
  periodic: { en: 'Glassium Elements', ja: '元素周期表' },
  dictionary: { en: 'Glassium Lexicon', ja: 'IT用語辞典' },
  sysinfo: { en: 'Glassium Diagnostics', ja: 'システム診断' },
  sonicstudio: { en: 'Glassium Sonic 3D', ja: '立体音響 ＆ EQ' },
  glassexcel: { en: 'Glassium Sheet', ja: '表計算シート' },
  glassppt: { en: 'Glassium Stage', ja: 'プレゼン資料' },
  glassnote: { en: 'Glassium Note', ja: 'デジタルノート' },
  tsxrunner: { en: 'Glassium TSX Studio', ja: 'TSX 開発スタジオ' },
  garageband: { en: 'GarageBand Studio', ja: 'GarageBand スタジオ' },
};

const LEGACY_BILINGUAL_TITLES = new Set([
  'Spect Studio (お絵かき)',
  'Pomodoro Timer (集中タイマー)',
  'Unit Converter (単位変換)',
  'Color Studio (カラーピッカー)',
  'Password Generator (パスワード生成)',
  'QR Matrix Studio (QRコード作成)',
  'JSON Formatter (JSON整形)',
  'Regex Tester (正規表現テスト)',
  'Markdown Reader (MDビューア)',
  'Kanban Board (カンバン管理)',
  'Habit Tracker (習慣トラッカー)',
  'Expense Ledger (家計簿・収支)',
  'Health & BMI (健康・BMI計算)',
  'World Clock Hub (世界時計)',
  'Morse & Cipher (モールス変換)',
  'Base64 & URL Tool (エンコーダー)',
  'Text Diff Viewer (差分比較)',
  'Word Analyzer (文字数カウント)',
  'Flashcards Deck (暗記カード)',
  'Idea Board (アイデア付箋)',
  '808 Drum Pad (ドラムパッド)',
  'Frequency Synth (周波数ジェネレータ)',
  'Cyber Minesweeper (マインスイーパー)',
  'Tic-Tac-Toe AI (〇×ゲーム)',
  'Memory Match (神経衰弱)',
  'Typing Trainer (タイピング練習)',
  'Mini Sudoku (ナンプレパズル)',
  'Glassium Elements (元素周期表)',
  'Glassium Lexicon (IT・用語辞典)',
  'Glassium Diagnostics (システム診断)',
  'Glassium Sonic 3D (立体音響 & システムEQ)',
  'Glassium Sheet (Excel 表計算)',
  'Glassium Stage (PowerPoint スライド)',
  'Glassium Note (OneNote デジタルノート)',
]);

export function getLocalizedAppTitle(
  appId: WindowAppId,
  language: OSLanguage,
  rawTitle?: string
): string {
  const entry = APP_LOCALIZED_TITLES[appId as AppId];
  if (!entry) {
    return rawTitle || String(appId);
  }
  if (
    !rawTitle ||
    rawTitle === entry.en ||
    rawTitle === entry.ja ||
    LEGACY_BILINGUAL_TITLES.has(rawTitle)
  ) {
    return language === 'ja' ? entry.ja : entry.en;
  }
  return rawTitle;
}

