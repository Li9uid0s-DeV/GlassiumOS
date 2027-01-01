import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useMemo,
  useRef,
  useEffect,
  ReactNode,
} from 'react';
import {
  AppId,
  WindowState,
  TaskbarAlign,
  DesktopIconSize,
  DESKTOP_ICON_SIZE_PRESETS,
  ThemeMode,
  AccentColor,
  ACCENT_COLOR_PRESETS,
  ShellMode,
  MobileOSMode,
  WindowsTaskbarStyle,
  DesignEngine,
  NebulaPreset,
  LockScreenStyle,
  InstalledApp,
  StoreApp,
  STORE_CATALOG,
  StoreTheme,
  STORE_THEMES,
  CalendarTask,
  UserProfile,
  NotificationItem,
  VirtualDesktop,
  UIStyle,
  SleepClockStyle,
  SleepBackground,
  ClockPosition,
  OSLanguage,
  getLocalizedAppTitle,
} from './types';
import { VirtualFolder, getInitialFileSystem, VirtualNode } from './fileSystem';
import { WALLPAPERS } from './wallpapers';
import { soundService } from './soundService';
import { getCachedBingWallpapers, getDesktopBingIndex } from './bingWallpaperService';
import {
  STORAGE_GUARD_EVENT,
  formatStorageBytes,
  safeSetJson,
  type StorageGuardEventDetail,
} from './storageGuard';
import {
  findMissingLocalFileIds,
  getWallpaperIdbKey,
  hydrateFileNodeContent,
  migrateCustomWallpapersToIdb,
  migrateFileSystemContentToIdb,
  saveIdbMigrationStatus,
} from './idbMigrationService';
import { loadLocalTextAsset, saveLocalTextAsset } from './cloudSyncService';
import {
  CLOUD_SYNC_ALERT_EVENT,
  startCloudSyncDomains,
  stopCloudSyncDomains,
  type CloudSyncAlertDetail,
} from './cloudSyncDomains';

export interface StartMenuAnchor {
  x: number;
  y?: number;
  width: number;
  height?: number;
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}
import {
  DevicePerformanceReport,
  evaluateDevicePerformance,
  getSavedLiteModeDecision,
  saveLiteModeDecision,
} from './devicePerformance';
import {
  DockEdge,
  DockHideMode,
  ShellLayoutPersisted,
  ShellLayoutState,
  SHELL_LAYOUT_EVENT,
  buildShellLayoutState,
  loadAndMigrateShellLayout,
  readCurrentShellInsetsFromDom,
  sanitizeShellMode,
  saveShellLayoutPersisted,
  syncShellLayoutCssVars,
  updateShellLayoutForMode,
} from './shellLayout';
import {
  migrateLegacyCredentialsOnBoot,
  purgeLegacyGlassbloxSessions,
  sanitizeLocalUserProfile,
} from './pinSecurity';
import { loadAIProviderConfig } from './aiClient';
import {
  checkForOtaUpdate,
  CURRENT_OS_VERSION,
  LS_OTA_UPDATED_FLAG_KEY,
  OtaCheckResult,
} from './otaUpdateService';
import { auth, onAuthStateChanged, type FirebaseUser } from './firebaseService';
import { getMusicSettings, saveMusicSettings } from './proxyService';
import { globalAudio } from './globalAudioManager';
import {
  wakeLockManager,
  type WakeLockPolicy,
  type WakeLockReason,
  type WakeLockRuntimeState,
} from './wakeLockManager';
import {
  DOCK_PINNED_APPS_EVENT_NAME,
  MUSIC_SETTINGS_CHANGED_EVENT,
  SHELL_SYNC_DEBOUNCE_MS,
  type ShellSyncStatus,
  type SyncedShellSettings,
  buildSyncedShellSettingsPayload,
  getShellSettingsFingerprint,
  loadShellSyncMeta,
  pushShellSettingsToCloud,
  readDockPinnedAppsLocal,
  saveShellSyncMeta,
  subscribeShellSettingsSync,
  writeDockPinnedAppsLocal,
} from './shellSettingsSync';

export interface DeskStickyNote {
  id: string;
  text: string;
  color: 'cyan' | 'violet' | 'amber' | 'emerald' | 'rose';
  x: number;
  y: number;
}

export type Wallpaper =
  | 'bing'
  | 'dynamic-world'
  | 'live2d'
  | 'golden-sparkle'
  | 'space'
  | 'aurora'
  | 'sunset'
  | 'ocean'
  | 'forest'
  | 'cosmic'
  | 'bloom'
  | 'shader';

export type Theme = 'dark' | 'light';
export type AuroraColor =
  | 'golden-sparkle'
  | 'amethyst-cyan-silk'
  | 'abyssal-deep-ocean'
  | 'polar-emerald-aurora'
  | 'neon-cyber-dusk'
  | 'crimson-rose-nebula'
  | 'cyan-violet'
  | 'emerald-sky'
  | 'rose-gold'
  | 'ocean-blue'
  | 'sunset-magenta'
  | 'solar-gold'
  | 'arctic-ice'
  | 'sakura-silk'
  | 'cyber-grid'
  | 'starlight-pulse'
  | 'classic-aurora-orbs'
  | 'classic-synthwave-sun'
  | 'classic-deep-ocean'
  | 'classic-matrix-rain'
  | 'classic-galaxy-vortex'
  | 'classic-crystal-net'
  | 'classic-fireflies-forest'
  | 'classic-plasma-nebula';

export interface CustomWallpaper {
  id: string;
  name: string;
  dataUrl: string;
  idbAssetId?: string;
}

export interface OpenOptions {
  title?: string;
  payload?: unknown;
  width?: number;
  height?: number;
  icon?: string;
}

export interface OSContextValue {
  windows: WindowState[];
  mountedWindows: WindowState[];
  openApp: (appId: AppId, opts?: OpenOptions) => void;
  closeWindow: (id: string) => void;
  focusWindow: (id: string) => void;
  minimizeWindow: (id: string) => void;
  toggleMaximize: (id: string) => void;
  updateWindowRect: (id: string, rect: Partial<Pick<WindowState, 'x' | 'y' | 'width' | 'height'>>) => void;
  restoreWindow: (id: string) => void;
  getTopWindowId: () => string | null;

  fileSystem: VirtualFolder;
  setFileSystem: React.Dispatch<React.SetStateAction<VirtualFolder>>;
  saveFile: (path: string[], name: string, content: string) => void;
  createFolder: (path: string[], folderName: string) => void;
  deleteNode: (path: string[], nodeName: string) => void;
  openFileNode: (node: VirtualNode) => void;
  recycleFile: (path: string[], nodeName: string) => void;
  emptyRecycleBin: () => void;
  restoreRecycleFile: (nodeName: string) => void;

  wallpaper: Wallpaper;
  setWallpaper: (w: Wallpaper) => void;
  customWallpapers: CustomWallpaper[];
  addCustomWallpaper: (name: string, dataUrl: string) => void;
  selectedCustomId: string | null;
  setSelectedCustomId: (id: string | null) => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
  themeMode: ThemeMode;
  setThemeMode: (m: ThemeMode) => void;
  accentColor: AccentColor;
  setAccentColor: (c: AccentColor) => void;
  customThemeHex: string | null;
  setCustomThemeHex: (hex: string | null) => void;
  darkModeColorHex: string;
  setDarkModeColorHex: (hex: string) => void;
  lightModeColorHex: string;
  setLightModeColorHex: (hex: string) => void;
  isWallpaperBright: boolean;
  activeThemeRgb: [number, number, number];
  resolvedAccentHex: string;
  resolvedAccentRgb: string;
  language: OSLanguage;
  setLanguage: (lang: OSLanguage) => void;

  // Customization & Shell Engines
  uiStyle: UIStyle;
  setUiStyle: (style: UIStyle) => void;
  shellMode: ShellMode;
  setShellMode: (mode: ShellMode) => void;
  taskbarStyle: WindowsTaskbarStyle;
  setTaskbarStyle: (style: WindowsTaskbarStyle) => void;
  designEngine: DesignEngine;
  setDesignEngine: (engine: DesignEngine) => void;
  nebulaPreset: NebulaPreset;
  setNebulaPreset: (preset: NebulaPreset) => void;
  sleepClockStyle: SleepClockStyle;
  setSleepClockStyle: (style: SleepClockStyle) => void;
  sleepBackground: SleepBackground;
  setSleepBackground: (bg: SleepBackground) => void;
  clockPosition: ClockPosition;
  setClockPosition: (pos: ClockPosition) => void;
  temperature: number;

  // Fine-grain sliders & 3D Liquid Glass Physics
  blurAmount: number;
  setBlurAmount: (v: number) => void;
  cornerRadius: number;
  setCornerRadius: (v: number) => void;
  transparency: number;
  setTransparency: (v: number) => void;
  animSpeed: number;
  setAnimSpeed: (v: number) => void;
  glassCurvature: number;
  setGlassCurvature: (v: number) => void;
  glassSpecular: number;
  setGlassSpecular: (v: number) => void;
  glassWobble: number;
  setGlassWobble: (v: number) => void;
  glassDispersion: number;
  setGlassDispersion: (v: number) => void;
  glassNoise: number;
  setGlassNoise: (v: number) => void;

  // 2D Aurora Live Wallpaper Settings
  auroraColor: AuroraColor;
  setAuroraColor: (c: AuroraColor) => void;
  auroraSpeed: number;
  setAuroraSpeed: (v: number) => void;
  auroraIntensity: number;
  setAuroraIntensity: (v: number) => void;
  auroraParticles: boolean;
  setAuroraParticles: (v: boolean) => void;

  quickSettings: { wifi: boolean; bluetooth: boolean; darkMode: boolean; dnd?: boolean; liteMode?: boolean; batterySaver?: boolean };
  toggleQuick: (key: 'wifi' | 'bluetooth' | 'darkMode' | 'dnd' | 'liteMode' | 'batterySaver') => void;

  // Android & iOS Mobile Quick Controls
  androidQuickSettings: {
    wifi: boolean;
    bluetooth: boolean;
    flashlight: boolean;
    airplane: boolean;
    batterySaver: boolean;
    doNotDisturb: boolean;
  };
  toggleAndroidQuick: (key: 'wifi' | 'bluetooth' | 'flashlight' | 'airplane' | 'batterySaver' | 'doNotDisturb') => void;
  volume: number;
  setVolume: (v: number) => void;
  brightness: number;
  setBrightness: (v: number) => void;

  // Dynamic Island
  dynamicIslandEvent: { title: string; subtitle?: string; icon?: string } | null;
  triggerDynamicIsland: (title: string, subtitle?: string, icon?: string, durationMs?: number) => void;

  // OTA Update Status
  otaStatus: OtaCheckResult | null;
  refreshOtaStatus: () => Promise<OtaCheckResult>;

  liteMode: boolean;
  setLiteMode: (v: boolean) => void;
  devicePerformance: DevicePerformanceReport;
  refreshDevicePerformance: () => DevicePerformanceReport;
  taskbarAlign: TaskbarAlign;
  setTaskbarAlign: (a: TaskbarAlign) => void;
  /** Unified single-source shell layout state (Step 11-1) */
  shellLayout: ShellLayoutState;
  setDockEdge: (edge: DockEdge) => void;
  setDockHideMode: (mode: DockHideMode) => void;
  setDockFloating: (floating: boolean) => void;
  setShellBarHidden: (hidden: boolean) => void;
  setTopSystemBarHidden: (hidden: boolean) => void;
  reportShellBarThickness: (thicknessPx: number | null) => void;
  reportTopBarHeight: (heightPx: number | null) => void;
  /** Compatibility view derived from shellLayout.hideMode !== 'always' */
  autoHideTaskbar: boolean;
  setAutoHideTaskbar: (v: boolean) => void;

  /** Non-secret shell settings account sync (Step 11-5) */
  shellSyncStatus: ShellSyncStatus;
  shellSyncEnabled: boolean;
  setShellSyncEnabled: (enabled: boolean) => void;
  shellLastSyncedAt: number | null;
  shellSyncAccountEmail: string | null;
  shellSyncErrorCode: string | null;
  syncShellSettingsNow: () => Promise<boolean>;

  startOpen: boolean;
  setStartOpen: (v: boolean) => void;
  toggleStart: () => void;
  startMenuAnchor: StartMenuAnchor | null;
  setStartMenuAnchor: (anchor: StartMenuAnchor | null) => void;

  // App Store & Installed Apps
  installedApps: InstalledApp[];
  installApp: (app: Partial<StoreApp> & { name: string; icon: string; description: string; author: string; category: 'utilities' | 'games' | 'office' | 'audio' }) => void;
  uninstallApp: (appId: string) => void;
  launchInstalledApp: (appId: string) => void;
  isInstalled: (appId: string) => boolean;
  storeCatalog: StoreApp[];

  // Themes Catalog & Downloads
  storeThemes: StoreTheme[];
  installedThemeIds: string[];
  currentThemeId: string | null;
  installTheme: (themeId: string) => void;
  uninstallTheme: (themeId: string) => void;
  applyThemeConfig: (themeId: string) => void;
  isThemeInstalled: (themeId: string) => boolean;

  // Calendar & Task Scheduler
  calendarTasks: CalendarTask[];
  addTask: (task: Omit<CalendarTask, 'id'>) => void;
  toggleTask: (id: string) => void;
  deleteTask: (id: string) => void;

  // Lock screen & Security
  locked: boolean;
  lockSystem: () => void;
  unlockSystem: () => void;
  autoLockMinutes: number;
  setAutoLockMinutes: (mins: number) => void;

  // Screen Wake Lock
  wakeLockState: WakeLockRuntimeState;
  acquireWakeLock: (reason: WakeLockReason) => void;
  releaseWakeLock: (reason: WakeLockReason) => void;
  setWakeLockManualHold: (hold: boolean) => void;
  updateWakeLockPolicy: (patch: Partial<WakeLockPolicy>) => void;
  retryWakeLock: () => Promise<void>;

  // User Profile & Setup State
  user: UserProfile | null;
  setUser: (u: UserProfile | null) => void;
  showWelcome: boolean;
  setWelcome: (v: boolean) => void;
  setupWizardActive: boolean;
  setSetupWizardActive: (v: boolean) => void;

  // Notification Center
  notifications: NotificationItem[];
  addNotification: (n: Omit<NotificationItem, 'id' | 'timestamp'>) => void;
  clearNotifications: () => void;
  dismissNotification: (id: string) => void;

  // System Flyouts
  widgetsOpen: boolean;
  toggleWidgets: () => void;
  copilotOpen: boolean;
  toggleCopilot: () => void;
  controlCenterOpen: boolean;
  toggleControlCenter: () => void;
  launchpadOpen: boolean;
  toggleLaunchpad: () => void;

  // Lock Screen Customizer & Touch Mode
  lockScreenStyle: LockScreenStyle;
  setLockScreenStyle: (style: LockScreenStyle) => void;
  touchMode: boolean;
  setTouchMode: (val: boolean | ((prev: boolean) => boolean)) => void;

  // Sound effects & window management
  soundEnabled: boolean;
  setSoundEnabled: (v: boolean) => void;
  snapAllWindows5050: () => void;
  playSound: (type: 'open' | 'click' | 'lock' | 'notify') => void;

  // Virtual Desktops ("デスク機能" / Task View)
  desktops: VirtualDesktop[];
  activeDesktopId: string;
  taskViewOpen: boolean;
  setTaskViewOpen: (v: boolean) => void;
  toggleTaskView: () => void;
  switchDesktop: (id: string) => void;
  createDesktop: () => void;
  removeDesktop: (id: string) => void;
  moveWindowToDesktop: (winId: string, desktopId: string) => void;

  // Grid-Snapped Desktop Icon Positions & Sizing
  desktopIconPositions: Record<string, { x: number; y: number }>;
  updateDesktopIconPosition: (id: string, x: number, y: number) => void;
  resetDesktopIconPositions: (snapToGrid?: boolean) => void;
  desktopIconSize: DesktopIconSize;
  setDesktopIconSize: (size: DesktopIconSize) => void;
  gridSnapEnabled: boolean;
  setGridSnapEnabled: (v: boolean) => void;

  // Desk Sticky Notes ("デスク付箋")
  deskNotes: DeskStickyNote[];
  addDeskNote: () => void;
  updateDeskNote: (id: string, patch: Partial<DeskStickyNote>) => void;
  deleteDeskNote: (id: string) => void;

  closeAllWindows: () => void;
  isMobileClient: boolean;
  isRealMobileDevice: boolean;
  isMobileUI: boolean;
  mobilePreviewEnabled: boolean;
  setMobilePreviewEnabled: (enabled: boolean) => void;
  mobileOsMode: MobileOSMode;
  setMobileOsMode: (mode: MobileOSMode) => void;
  mobileOobeOpen: boolean;
  setMobileOobeOpen: (open: boolean) => void;
}

const OSContext = createContext<OSContextValue | null>(null);

const APP_DEFAULTS: Record<AppId, { title: string; icon: string; width: number; height: number }> = {
  explorer: { title: 'Files', icon: 'FolderOpen', width: 800, height: 530 },
  browser: { title: 'Browser', icon: 'Globe', width: 920, height: 600 },
  terminal: { title: 'Terminal', icon: 'SquareTerminal', width: 700, height: 450 },
  settings: { title: 'Settings', icon: 'Settings', width: 780, height: 560 },
  notepad: { title: 'Editor', icon: 'FileText', width: 640, height: 500 },
  game: { title: 'Arcade Games', icon: 'Gamepad2', width: 880, height: 590 },
  appstore: { title: 'App Store', icon: 'Store', width: 850, height: 610 },
  calculator: { title: 'Calculator', icon: 'Calculator', width: 380, height: 540 },
  taskmanager: { title: 'Task Manager', icon: 'Cpu', width: 740, height: 510 },
  sysmon: { title: 'System Monitor', icon: 'Activity', width: 740, height: 520 },
  calendar: { title: 'Calendar', icon: 'Calendar', width: 820, height: 550 },
  synth: { title: 'Music', icon: 'Music', width: 880, height: 580 },
  chat: { title: 'Glassium Chat', icon: 'MessageSquare', width: 940, height: 620 },
  entertainment: { title: 'Entertainment', icon: 'Tv', width: 960, height: 640 },
  glassblox: { title: 'Glassblox', icon: 'glassblox', width: 1020, height: 660 },
  weather: { title: 'Weather', icon: 'CloudSun', width: 840, height: 580 },
  clock: { title: 'Clock', icon: 'Clock', width: 780, height: 540 },
  ai: { title: 'AI Assistant', icon: 'Sparkles', width: 860, height: 600 },
  studio: { title: 'Glassium Studio', icon: 'studio', width: 900, height: 620 },
  retrocade: { title: 'RetroCade', icon: 'Gamepad2', width: 880, height: 600 },
  paint: { title: 'Spect Studio', icon: 'paint', width: 820, height: 560 },
  pomodoro: { title: 'Pomodoro Timer', icon: 'Clock', width: 520, height: 440 },
  unitconverter: { title: 'Unit Converter', icon: 'SlidersHorizontal', width: 620, height: 480 },
  colorpicker: { title: 'Color Studio', icon: 'Palette', width: 560, height: 460 },
  passgen: { title: 'Password Generator', icon: 'Key', width: 540, height: 440 },
  qrcode: { title: 'QR Matrix Studio', icon: 'Grid3x3', width: 500, height: 480 },
  jsonformat: { title: 'JSON Formatter', icon: 'Code2', width: 720, height: 500 },
  regex: { title: 'Regex Tester', icon: 'Search', width: 680, height: 480 },
  markdown: { title: 'Markdown Reader', icon: 'FileText', width: 780, height: 520 },
  kanban: { title: 'Kanban Board', icon: 'LayoutGrid', width: 840, height: 540 },
  habit: { title: 'Habit Tracker', icon: 'CheckCircle2', width: 700, height: 460 },
  expense: { title: 'Expense Ledger', icon: 'Calculator', width: 620, height: 480 },
  bmi: { title: 'Health & BMI', icon: 'Activity', width: 540, height: 440 },
  worldclock: { title: 'World Clock Hub', icon: 'Globe', width: 580, height: 480 },
  morse: { title: 'Morse & Cipher', icon: 'Zap', width: 560, height: 420 },
  base64: { title: 'Base64 & URL Tool', icon: 'Code2', width: 640, height: 480 },
  diff: { title: 'Text Diff Viewer', icon: 'Layers', width: 760, height: 520 },
  wordcount: { title: 'Word Analyzer', icon: 'FileText', width: 660, height: 480 },
  flashcards: { title: 'Flashcards Deck', icon: 'BookOpen', width: 600, height: 460 },
  whiteboard: { title: 'Idea Board', icon: 'PenTool', width: 740, height: 500 },
  drumpad: { title: '808 Drum Pad', icon: 'Music', width: 520, height: 480 },
  tuner: { title: 'Frequency Synth', icon: 'Volume2', width: 520, height: 440 },
  minesweeper: { title: 'Cyber Minesweeper', icon: 'Gamepad2', width: 480, height: 500 },
  tictactoe: { title: 'Tic-Tac-Toe AI', icon: 'Grid3x3', width: 460, height: 460 },
  memory: { title: 'Memory Match', icon: 'Sparkles', width: 480, height: 480 },
  typing: { title: 'Typing Trainer', icon: 'SquareTerminal', width: 680, height: 440 },
  sudoku: { title: 'Mini Sudoku', icon: 'Grid3x3', width: 480, height: 460 },
  periodic: { title: 'Glassium Elements', icon: 'Sparkles', width: 720, height: 500 },
  dictionary: { title: 'Glassium Lexicon', icon: 'BookOpen', width: 640, height: 480 },
  sysinfo: { title: 'Glassium Diagnostics', icon: 'Cpu', width: 620, height: 480 },
  sonicstudio: { title: 'Glassium Sonic 3D', icon: 'sonicstudio', width: 920, height: 620 },
  glassexcel: { title: 'Glassium Sheet', icon: 'glassexcel', width: 960, height: 640 },
  glassppt: { title: 'Glassium Stage', icon: 'glassppt', width: 980, height: 640 },
  glassnote: { title: 'Glassium Note', icon: 'glassnote', width: 940, height: 620 },
  tsxrunner: { title: 'Glassium TSX Studio', icon: 'tsxrunner', width: 900, height: 600 },
  garageband: { title: 'GarageBand Studio', icon: 'garageband', width: 1040, height: 680 },
};

const INITIAL_TASKS: CalendarTask[] = [
  { id: 'task-1', title: 'Review GlassiumOS 6 UI Guidelines', date: '2026-08-27', time: '14:00', category: 'system', completed: true, priority: 'high' },
  { id: 'task-2', title: 'Update Liquid Glass Refraction Presets', date: '2026-08-27', time: '16:30', category: 'work', completed: false, priority: 'medium' },
  { id: 'task-3', title: 'Prepare Release Documentation', date: '2026-08-28', time: '11:00', category: 'personal', completed: false, priority: 'low' },
];

const LS_KEY = 'glassium-os-v5.0-u1-settings';
const LS_APPS_KEY = 'glassium-os-v5.0-u4-installed-apps';
const LS_THEMES_KEY = 'glassium-os-v5.0-u1-installed-themes';
const LS_CURRENT_THEME_KEY = 'glassium-os-v5.0-u1-current-theme';
const LS_TASKS_KEY = 'glassium-os-v5.0-u1-calendar-tasks';
const LS_FS_KEY = 'glassium-os-v5.0-u1-filesystem';
const LS_ICON_POS_KEY = 'glassium-os-v5.0-u2-icon-positions';
const LS_DESK_NOTES_KEY = 'glassium-os-v5.0-u1-desk-notes';
const LS_DESKTOPS_KEY = 'glassium-os-v5.0-u1-desktops';
const LS_WINDOWS_KEY = 'glassium-os-v5.0-u3-windows';

export const DEFAULT_DESKTOP_ICON_ORDER = [
  'browser',
  'notepad',
  'terminal',
  'calculator',
  'explorer',
  'settings',
  'game',
  'synth',
  'entertainment',
  'chat',
  'glassblox',
  'calendar',
  'weather',
  'clock',
  'ai',
  'studio',
  'paint',
  'retrocade',
  'taskmanager',
  'appstore',
  'recycle',
];

export function computeDefaultIconPositions(
  iconSize: DesktopIconSize = 'medium'
): Record<string, { x: number; y: number }> {
  const preset = DESKTOP_ICON_SIZE_PRESETS[iconSize] ?? DESKTOP_ICON_SIZE_PRESETS.medium;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const maxRows = Math.max(3, Math.floor((vh - 76) / preset.cellH));
  const map: Record<string, { x: number; y: number }> = {};
  DEFAULT_DESKTOP_ICON_ORDER.forEach((id, idx) => {
    const col = Math.floor(idx / maxRows);
    const row = idx % maxRows;
    map[id] = {
      x: 16 + col * preset.cellW,
      y: 16 + row * preset.cellH,
    };
  });
  return map;
}

function loadPersisted<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed !== null && parsed !== undefined) {
        return parsed;
      }
    }
  } catch {
    // Ignore parse error
  }
  return fallback;
}

function clampWindowRect(
  rect: { x?: number; y?: number; width?: number; height?: number },
  fallbackW = 760,
  fallbackH = 520,
  options?: { allowPartialOffscreenX?: boolean }
): { x: number; y: number; width: number; height: number } {
  const vw = typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 800;
  const isCompactViewport = vw <= 640;
  const insets = readCurrentShellInsetsFromDom();
  const minLeft = isCompactViewport ? 0 : insets.left;
  const minTop = insets.top;
  const maxRight = isCompactViewport ? vw : Math.max(minLeft + 240, vw - insets.right);
  const maxBottom = isCompactViewport ? vh : Math.max(minTop + 200, vh - insets.bottom);
  const allowPartialOffscreenX = options?.allowPartialOffscreenX ?? false;

  const maxW = Math.max(240, isCompactViewport ? vw - 8 : maxRight - minLeft);
  const maxH = Math.max(200, allowPartialOffscreenX ? vh - minTop : maxBottom - minTop);
  const minW = Math.min(320, maxW);
  const minH = Math.min(220, maxH);

  const rawW = typeof rect.width === 'number' && Number.isFinite(rect.width) ? rect.width : fallbackW;
  const rawH = typeof rect.height === 'number' && Number.isFinite(rect.height) ? rect.height : fallbackH;
  const width = Math.max(minW, Math.min(maxW, Math.round(rawW)));
  const height = Math.max(minH, Math.min(maxH, Math.round(rawH)));

  let minX: number;
  let maxX: number;
  if (allowPartialOffscreenX && !isCompactViewport) {
    const minVisibleX = Math.min(160, Math.max(96, Math.round(width * 0.4)));
    minX = -(width - minVisibleX);
    maxX = Math.max(minLeft, vw - minVisibleX);
  } else {
    minX = minLeft;
    maxX = Math.max(minLeft, maxRight - width);
  }
  const maxY = allowPartialOffscreenX
    ? Math.max(minTop, vh - 44)
    : Math.max(minTop, maxBottom - height);
  const rawX = typeof rect.x === 'number' && Number.isFinite(rect.x) ? rect.x : Math.min(minLeft + 72, maxX);
  const rawY = typeof rect.y === 'number' && Number.isFinite(rect.y) ? rect.y : Math.min(minTop + 36, maxY);
  const x = Math.max(minX, Math.min(maxX, Math.round(rawX)));
  const y = Math.max(minTop, Math.min(maxY, Math.round(rawY)));
  return { x, y, width, height };
}

const WINDOW_Z_MIN = 100;
const WINDOW_Z_MAX = 499;

function allocateWindowZ(
  ws: WindowState[],
  zCounterRef: React.MutableRefObject<number>
): { baseWindows: WindowState[]; nextZ: number } {
  const highest = ws.reduce((m, w) => Math.max(m, w.zIndex || WINDOW_Z_MIN), Math.max(WINDOW_Z_MIN, zCounterRef.current));
  if (highest < WINDOW_Z_MAX - 8) {
    const nextZ = highest + 1;
    zCounterRef.current = nextZ;
    return { baseWindows: ws, nextZ };
  }
  // Re-normalize existing windows strictly into 100..499 preserving stacking order
  const sortedIds = [...ws].sort((a, b) => (a.zIndex || WINDOW_Z_MIN) - (b.zIndex || WINDOW_Z_MIN)).map((w) => w.id);
  const rankMap = new Map<string, number>();
  sortedIds.forEach((wid, idx) => rankMap.set(wid, WINDOW_Z_MIN + idx));
  const normalized = ws.map((w) => ({ ...w, zIndex: rankMap.get(w.id) ?? WINDOW_Z_MIN }));
  const nextZ = Math.min(WINDOW_Z_MAX, WINDOW_Z_MIN + sortedIds.length);
  zCounterRef.current = nextZ;
  return { baseWindows: normalized, nextZ };
}

export function OSProvider({ children }: { children: ReactNode }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const persistedSettings = loadPersisted<Record<string, any>>(LS_KEY, {});

  // Virtual Desktops ("デスク機能")
  const [desktops, setDesktops] = useState<VirtualDesktop[]>(() => {
    const loaded = loadPersisted<VirtualDesktop[]>(LS_DESKTOPS_KEY, [
      { id: 'desk-1', name: 'デスクトップ 1' },
      { id: 'desk-2', name: 'デスクトップ 2' },
    ]);
    return Array.isArray(loaded) && loaded.length > 0
      ? loaded
      : [
          { id: 'desk-1', name: 'デスクトップ 1' },
          { id: 'desk-2', name: 'デスクトップ 2' },
        ];
  });
  const desktopsRef = useRef<VirtualDesktop[]>(desktops);
  desktopsRef.current = desktops;

  const [allWindows, setWindows] = useState<WindowState[]>(() => {
    const saved = loadPersisted<WindowState[]>(LS_WINDOWS_KEY, []);
    if (!Array.isArray(saved)) return [];
    const validDesktopIds = new Set(desktopsRef.current.map((d) => d.id));
    const primaryDesktopId = desktopsRef.current[0]?.id || 'desk-1';
    return saved
      .filter((w) => w && typeof w.id === 'string' && typeof w.appId === 'string')
      .map((w, idx) => {
        const safeRect = clampWindowRect(w);
        const desktopId = w.desktopId && validDesktopIds.has(w.desktopId) ? w.desktopId : primaryDesktopId;
        const rawZ = typeof w.zIndex === 'number' && Number.isFinite(w.zIndex) ? w.zIndex : WINDOW_Z_MIN + idx;
        const clampedZ = Math.max(WINDOW_Z_MIN, Math.min(WINDOW_Z_MAX - 10, rawZ));
        return {
          ...w,
          ...safeRect,
          desktopId,
          zIndex: clampedZ,
        };
      });
  });
  const windows = useMemo(() => allWindows.filter((w) => !w.closed), [allWindows]);
  const mountedWindows = windows;
  const zCounter = useRef(
    Math.min(
      WINDOW_Z_MAX - 10,
      allWindows.reduce((max, w) => Math.max(max, w.zIndex || WINDOW_Z_MIN), WINDOW_Z_MIN) + 1
    )
  );
  const idCounter = useRef(
    allWindows.reduce((max, w) => {
      const m = /^win-(\d+)$/.exec(w.id);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0) + 1
  );

  const [activeDesktopId, setActiveDesktopId] = useState<string>(() => desktops[0]?.id || 'desk-1');
  const [taskViewOpen, setTaskViewOpen] = useState<boolean>(false);

  // Keep all open non-maximized windows (including titlebar & controls) inside the visible viewport on resize/rotation
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const reclampAll = () => {
      setWindows((ws) =>
        ws.map((w) => {
          if (w.maximized) return w;
          const nextRect = clampWindowRect(w, w.width, w.height, { allowPartialOffscreenX: false });
          if (
            nextRect.x === w.x &&
            nextRect.y === w.y &&
            nextRect.width === w.width &&
            nextRect.height === w.height
          ) {
            return w;
          }
          return { ...w, ...nextRect };
        })
      );
    };
    const handleResize = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(reclampAll, 100);
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      vv?.removeEventListener('resize', handleResize);
      if (timer) clearTimeout(timer);
    };
  }, []);

  const [desktopIconSize, setDesktopIconSizeState] = useState<DesktopIconSize>(() => {
    const candidate = persistedSettings.desktopIconSize as DesktopIconSize;
    return candidate && DESKTOP_ICON_SIZE_PRESETS[candidate] ? candidate : 'medium';
  });
  const [gridSnapEnabled, setGridSnapEnabled] = useState<boolean>(
    persistedSettings.gridSnapEnabled ?? true
  );

  // Grid-Snapped Desktop Icon Positions
  const [desktopIconPositions, setDesktopIconPositions] = useState<Record<string, { x: number; y: number }>>(() => {
    const rawSize = persistedSettings.desktopIconSize as DesktopIconSize;
    const initialSize = rawSize && DESKTOP_ICON_SIZE_PRESETS[rawSize] ? rawSize : 'medium';
    const preset = DESKTOP_ICON_SIZE_PRESETS[initialSize] ?? DESKTOP_ICON_SIZE_PRESETS.medium;
    const defaults = computeDefaultIconPositions(initialSize);
    const saved = loadPersisted<Record<string, { x: number; y: number }>>(LS_ICON_POS_KEY, {});
    const merged = { ...defaults, ...(saved && typeof saved === 'object' ? saved : {}) };
    // Ensure all initial positions are aligned to grid slots
    const snapped: Record<string, { x: number; y: number }> = {};
    const occupied = new Set<string>();
    Object.entries(merged).forEach(([key, pos]) => {
      if (!pos || typeof pos.x !== 'number' || typeof pos.y !== 'number') return;
      let col = Math.max(0, Math.round((pos.x - 16) / preset.cellW));
      let row = Math.max(0, Math.round((pos.y - 16) / preset.cellH));
      while (occupied.has(`${col},${row}`)) {
        row += 1;
        if (row > 6) {
          row = 0;
          col += 1;
        }
      }
      occupied.add(`${col},${row}`);
      snapped[key] = {
        x: 16 + col * preset.cellW,
        y: 16 + row * preset.cellH,
      };
    });
    return snapped;
  });

  // Desk Sticky Notes ("デスク付箋")
  const [deskNotes, setDeskNotes] = useState<DeskStickyNote[]>(() => {
    const loaded = loadPersisted<DeskStickyNote[]>(LS_DESK_NOTES_KEY, []);
    return Array.isArray(loaded) ? loaded : [];
  });

  const [fileSystem, setFileSystem] = useState<VirtualFolder>(() =>
    loadPersisted<VirtualFolder>(LS_FS_KEY, getInitialFileSystem())
  );

  // Default to 'dynamic-world' (u3 Time/Wind/Weather/Season/Event Dynamic Wallpaper) on u3 upgrade
  const [wallpaper, setWallpaper] = useState<Wallpaper>(() => {
    try {
      const u3Migrated = localStorage.getItem('glassium_v5.0_u3_wallpaper_migrated');
      if (!u3Migrated) {
        localStorage.setItem('glassium_v5.0_u3_wallpaper_migrated', 'true');
        return 'dynamic-world';
      }
    } catch {
      // ignore
    }
    return (persistedSettings.wallpaper as Wallpaper) ?? 'dynamic-world';
  });
  const [customWallpapers, setCustomWallpapers] = useState<CustomWallpaper[]>(persistedSettings.customWallpapers ?? []);
  const [selectedCustomId, setSelectedCustomId] = useState<string | null>(persistedSettings.selectedCustomId ?? null);
  const [themeMode, setThemeModeState] = useState<ThemeMode>(
    (persistedSettings.themeMode as ThemeMode) ?? (persistedSettings.theme as ThemeMode) ?? 'dark'
  );
  const [theme, setThemeState] = useState<Theme>(persistedSettings.theme ?? 'dark');
  const [accentColor, setAccentColor] = useState<AccentColor>(() => {
    try {
      const u3AccentMigrated = localStorage.getItem('glassium_v5.0_u3_accent_migrated');
      if (!u3AccentMigrated) {
        localStorage.setItem('glassium_v5.0_u3_accent_migrated', 'true');
        return (persistedSettings.accentColor as AccentColor) ?? 'dynamic';
      }
    } catch {
      // ignore
    }
    return (persistedSettings.accentColor as AccentColor) ?? 'dynamic';
  });
  const [customThemeHex, setCustomThemeHex] = useState<string | null>(
    (persistedSettings.customThemeHex as string | null) ?? null
  );
  const [darkModeColorHex, setDarkModeColorHex] = useState<string>(
    (persistedSettings.darkModeColorHex as string) ?? '#0b0f19'
  );
  const [lightModeColorHex, setLightModeColorHex] = useState<string>(
    (persistedSettings.lightModeColorHex as string) ?? '#f8fafc'
  );
  const [language, setLanguageState] = useState<OSLanguage>(() => {
    return loadPersisted<OSLanguage>('glassium-os-lang-v2', 'ja');
  });
  const setLanguage = useCallback((lang: OSLanguage) => {
    setLanguageState(lang);
    try {
      localStorage.setItem('glassium-os-lang-v2', JSON.stringify(lang));
    } catch {
      // ignore
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, []);
  const [customWallpaperBright, setCustomWallpaperBright] = useState<boolean>(false);
  const [customWallpaperRgb, setCustomWallpaperRgb] = useState<[number, number, number] | null>(null);
  const [liveCanvasRgb, setLiveCanvasRgb] = useState<[number, number, number] | null>(null);
  const [liveCanvasBright, setLiveCanvasBright] = useState<boolean | null>(null);
  const [dynamicWorldTick, setDynamicWorldTick] = useState<number>(0);

  // UI Styles & Shell Modes
  const [uiStyle, setUiStyleState] = useState<UIStyle>(() => {
    try {
      const raw = localStorage.getItem('glassium-ui-style');
      if (raw) {
        const cleaned = raw.startsWith('"') ? JSON.parse(raw) : raw;
        if (cleaned) return cleaned as UIStyle;
      }
    } catch {
      // fallback
    }
    return (persistedSettings.uiStyle as UIStyle) ?? 'glassium';
  });
  const setUiStyle = useCallback((style: UIStyle) => {
    setUiStyleState(style);
    try {
      localStorage.setItem('glassium-ui-style', JSON.stringify(style));
    } catch {
      // ignore
    }
    if (style === 'macos') {
      setShellMode('mac');
    } else if (style === 'one-ui') {
      setShellMode('dex');
    } else if (style === 'material3') {
      setShellMode('chromeos');
    }
  }, []);

  const [sleepClockStyle, setSleepClockStyleState] = useState<SleepClockStyle>(() => {
    return loadPersisted<SleepClockStyle>('glassium-sleep-clock', 'depth');
  });
  const setSleepClockStyle = useCallback((style: SleepClockStyle) => {
    setSleepClockStyleState(style);
    try {
      localStorage.setItem('glassium-sleep-clock', style);
    } catch {
      // ignore
    }
  }, []);

  const [sleepBackground, setSleepBackgroundState] = useState<SleepBackground>(() => {
    return loadPersisted<SleepBackground>('glassium-sleep-bg', 'aurora');
  });
  const setSleepBackground = useCallback((bg: SleepBackground) => {
    setSleepBackgroundState(bg);
    try {
      localStorage.setItem('glassium-sleep-bg', bg);
    } catch {
      // ignore
    }
  }, []);

  const [clockPosition, setClockPositionState] = useState<ClockPosition>(() => {
    return loadPersisted<ClockPosition>('glassium-clock-pos', 'center');
  });
  const setClockPosition = useCallback((pos: ClockPosition) => {
    setClockPositionState(pos);
    try {
      localStorage.setItem('glassium-clock-pos', pos);
    } catch {
      // ignore
    }
  }, []);

  const [temperature] = useState<number>(21);

  // Strict real smartphone detection — NEVER auto-switch PC desktop browsers on window resize!
  const [isRealMobileDevice] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    const isPhoneUA = /Android.*Mobile|iPhone|iPod|Windows Phone|BlackBerry|Opera Mini|IEMobile/i.test(ua);
    if (!isPhoneUA) return false;
    const hasCoarse =
      (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) ||
      (navigator.maxTouchPoints || 0) > 0;
    return hasCoarse;
  });

  // Manual Mobile UI Preview toggle (for PC users inside Settings only)
  const [mobilePreviewEnabled, setMobilePreviewEnabledState] = useState<boolean>(() => {
    try {
      return localStorage.getItem('glassium_mobile_ui_preview_v1') === 'true';
    } catch {
      return false;
    }
  });
  const setMobilePreviewEnabled = useCallback((enabled: boolean) => {
    setMobilePreviewEnabledState(enabled);
    try {
      localStorage.setItem('glassium_mobile_ui_preview_v1', enabled ? 'true' : 'false');
    } catch {
      // ignore storage failure
    }
  }, []);

  // 4 Mobile OS Modes (Glassium Mobile / iOS 26 / Android 17 / HyperOS 3)
  const [mobileOsMode, setMobileOsModeState] = useState<MobileOSMode>(() => {
    try {
      const saved = localStorage.getItem('glassium_mobile_os_mode_v1');
      if (saved === 'glassium-mobile' || saved === 'ios26' || saved === 'android17' || saved === 'hyperos3') {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'glassium-mobile';
  });
  const setMobileOsMode = useCallback((mode: MobileOSMode) => {
    setMobileOsModeState(mode);
    try {
      localStorage.setItem('glassium_mobile_os_mode_v1', mode);
    } catch {
      // ignore
    }
  }, []);

  // Dedicated Mobile OOBE state (auto-shown on real mobile devices on first launch; replayable from Settings)
  const [mobileOobeOpen, setMobileOobeOpen] = useState<boolean>(() => {
    if (!isRealMobileDevice) return false;
    try {
      return localStorage.getItem('glassium_mobile_setup_completed') !== 'true';
    } catch {
      return false;
    }
  });

  const isMobileUI = isRealMobileDevice || mobilePreviewEnabled;
  const isMobileClient = isMobileUI;

  // Shell & Design Engines — Always default to 'windows' on desktop PC browsers (never auto-flip by width)
  const [shellMode, setShellModeState] = useState<ShellMode>(() =>
    sanitizeShellMode(persistedSettings.shellMode, 'windows')
  );
  const setShellMode = useCallback((mode: ShellMode) => {
    setShellModeState(sanitizeShellMode(mode, 'windows'));
  }, []);
  const [taskbarStyle, setTaskbarStyle] = useState<WindowsTaskbarStyle>(persistedSettings.taskbarStyle ?? 'modern');
  const [designEngine, setDesignEngine] = useState<DesignEngine>(persistedSettings.designEngine ?? 'liquid-glass');
  const [nebulaPreset, setNebulaPreset] = useState<NebulaPreset>(persistedSettings.nebulaPreset ?? 'gargantua');

  // Touch Device Detection without forcefully breaking window management
  useEffect(() => {
    const handleTouch = (e: TouchEvent | PointerEvent) => {
      if ('pointerType' in e && e.pointerType !== 'touch') return;
      // Mark touchMode as enabled for touch-friendly UI spacing & controls
      setTouchMode(true);
    };

    window.addEventListener('touchstart', handleTouch, { passive: true });
    window.addEventListener('pointerdown', handleTouch, { passive: true });

    return () => {
      window.removeEventListener('touchstart', handleTouch);
      window.removeEventListener('pointerdown', handleTouch);
    };
  }, []);

  // Sliders & 3D Glass Physics
  const [blurAmount, setBlurAmount] = useState<number>(persistedSettings.blurAmount ?? 24);
  const [cornerRadius, setCornerRadius] = useState<number>(persistedSettings.cornerRadius ?? 18);
  const [transparency, setTransparency] = useState<number>(persistedSettings.transparency ?? 78);
  const [animSpeed, setAnimSpeed] = useState<number>(persistedSettings.animSpeed ?? 1.0);
  const [glassCurvature, setGlassCurvature] = useState<number>(persistedSettings.glassCurvature ?? 32);
  const [glassSpecular, setGlassSpecular] = useState<number>(persistedSettings.glassSpecular ?? 75);
  const [glassWobble, setGlassWobble] = useState<number>(persistedSettings.glassWobble ?? 75);
  const [glassDispersion, setGlassDispersion] = useState<number>(persistedSettings.glassDispersion ?? 6);
  const [glassNoise, setGlassNoise] = useState<number>(persistedSettings.glassNoise ?? 18);

  // Aurora Live Wallpaper Controls (Default to 2-versions-ago default 'amethyst-cyan-silk')
  const [auroraColor, setAuroraColor] = useState<AuroraColor>(persistedSettings.auroraColor ?? 'amethyst-cyan-silk');
  const [auroraSpeed, setAuroraSpeed] = useState<number>(persistedSettings.auroraSpeed ?? 1.0);
  const [auroraIntensity, setAuroraIntensity] = useState<number>(persistedSettings.auroraIntensity ?? 78);
  const [auroraParticles, setAuroraParticles] = useState<boolean>(persistedSettings.auroraParticles ?? true);

  const initialLiteMode =
    typeof persistedSettings.liteMode === 'boolean'
      ? persistedSettings.liteMode
      : getSavedLiteModeDecision() === 'lite';

  const [quickSettings, setQuickSettings] = useState<{
    wifi: boolean;
    bluetooth: boolean;
    darkMode: boolean;
    dnd?: boolean;
    liteMode?: boolean;
    batterySaver?: boolean;
  }>(() => ({
    wifi: true,
    bluetooth: false,
    darkMode: true,
    dnd: false,
    batterySaver: false,
    ...(persistedSettings.quickSettings || {}),
    liteMode: initialLiteMode,
  }));
  const [liteMode, setLiteModeState] = useState<boolean>(initialLiteMode);
  const [devicePerformance, setDevicePerformance] = useState<DevicePerformanceReport>(() =>
    evaluateDevicePerformance()
  );
  const refreshDevicePerformance = useCallback(() => {
    const next = evaluateDevicePerformance(true);
    setDevicePerformance(next);
    return next;
  }, []);
  const setLiteMode = useCallback((next: boolean) => {
    setLiteModeState(next);
    setQuickSettings((q) => (q.liteMode === next ? q : { ...q, liteMode: next }));
    saveLiteModeDecision(next ? 'lite' : 'standard');
  }, []);
  const [taskbarAlign, setTaskbarAlign] = useState<TaskbarAlign>(persistedSettings.taskbarAlign ?? 'center');
  const [shellLayoutPersisted, setShellLayoutPersisted] = useState<ShellLayoutPersisted>(() =>
    loadAndMigrateShellLayout(Boolean(persistedSettings.autoHideTaskbar))
  );
  const [isShellBarHidden, setIsShellBarHiddenState] = useState<boolean>(false);
  const [isTopSystemBarHidden, setIsTopSystemBarHiddenState] = useState<boolean>(false);
  const [measuredBarThickness, setMeasuredBarThickness] = useState<number | null>(null);
  const [measuredTopBarHeight, setMeasuredTopBarHeight] = useState<number | null>(null);
  const [viewportDims, setViewportDims] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 800,
  }));

  useEffect(() => {
    const syncViewport = () => {
      const nextW = window.innerWidth || 1280;
      const nextH = window.innerHeight || 800;
      setViewportDims((prev) => (prev.w === nextW && prev.h === nextH ? prev : { w: nextW, h: nextH }));
    };
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
    };
  }, []);

  useEffect(() => {
    const onShellLayoutEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<ShellLayoutPersisted>).detail;
      if (!detail) return;
      setShellLayoutPersisted((prev) =>
        prev.dockEdge === detail.dockEdge &&
        prev.hideMode === detail.hideMode &&
        prev.floating === detail.floating &&
        JSON.stringify(prev.byMode ?? null) === JSON.stringify(detail.byMode ?? null)
          ? prev
          : { ...detail, migratedFromLegacy: true }
      );
    };
    window.addEventListener(SHELL_LAYOUT_EVENT, onShellLayoutEvent);
    return () => window.removeEventListener(SHELL_LAYOUT_EVENT, onShellLayoutEvent);
  }, []);

  const shellModeRef = useRef<ShellMode>(shellMode);
  shellModeRef.current = shellMode;

  const updateShellLayoutPersisted = useCallback(
    (patch: Partial<Pick<ShellLayoutPersisted, 'dockEdge' | 'hideMode' | 'floating'>>) => {
      setShellLayoutPersisted((prev) => {
        const next = updateShellLayoutForMode(prev, shellModeRef.current, patch);
        saveShellLayoutPersisted(next);
        return next;
      });
    },
    []
  );

  const setDockEdge = useCallback(
    (dockEdge: DockEdge) => updateShellLayoutPersisted({ dockEdge }),
    [updateShellLayoutPersisted]
  );
  const setDockHideMode = useCallback(
    (hideMode: DockHideMode) => updateShellLayoutPersisted({ hideMode }),
    [updateShellLayoutPersisted]
  );
  const setDockFloating = useCallback(
    (floating: boolean) => updateShellLayoutPersisted({ floating }),
    [updateShellLayoutPersisted]
  );
  const setShellBarHidden = useCallback((hidden: boolean) => {
    setIsShellBarHiddenState((prev) => (prev === hidden ? prev : hidden));
  }, []);
  const setTopSystemBarHidden = useCallback((hidden: boolean) => {
    setIsTopSystemBarHiddenState((prev) => (prev === hidden ? prev : hidden));
  }, []);
  const reportShellBarThickness = useCallback((thicknessPx: number | null) => {
    setMeasuredBarThickness((prev) => {
      const normalized =
        typeof thicknessPx === 'number' && Number.isFinite(thicknessPx) ? Math.round(thicknessPx) : null;
      return prev === normalized ? prev : normalized;
    });
  }, []);
  const reportTopBarHeight = useCallback((heightPx: number | null) => {
    setMeasuredTopBarHeight((prev) => {
      const normalized =
        typeof heightPx === 'number' && Number.isFinite(heightPx) ? Math.round(heightPx) : null;
      return prev === normalized ? prev : normalized;
    });
  }, []);

  // Compatibility alias derived strictly from unified shellLayout (zero double management)
  const autoHideTaskbar = shellLayoutPersisted.hideMode !== 'always';
  const setAutoHideTaskbar = useCallback(
    (v: boolean) => {
      updateShellLayoutPersisted({ hideMode: v ? 'auto-hide' : 'always' });
    },
    [updateShellLayoutPersisted]
  );

  const hasMaximizedWindow = useMemo(
    () =>
      windows.some(
        (w) =>
          !w.closed &&
          !w.minimized &&
          w.maximized &&
          (!w.desktopId || w.desktopId === activeDesktopId)
      ),
    [windows, activeDesktopId]
  );

  const shellLayout = useMemo<ShellLayoutState>(
    () =>
      buildShellLayoutState({
        shellMode,
        uiStyle,
        isMobileClient,
        persisted: shellLayoutPersisted,
        measuredBarThickness,
        measuredTopBarHeight,
        isBarHidden: isShellBarHidden,
        isTopBarHidden: isTopSystemBarHidden,
        hasMaximizedWindow,
        viewportWidth: viewportDims.w,
        viewportHeight: viewportDims.h,
      }),
    [
      shellMode,
      uiStyle,
      isMobileClient,
      shellLayoutPersisted,
      measuredBarThickness,
      measuredTopBarHeight,
      isShellBarHidden,
      isTopSystemBarHidden,
      hasMaximizedWindow,
      viewportDims.w,
      viewportDims.h,
    ]
  );

  const shellLayoutRef = useRef(shellLayout);
  shellLayoutRef.current = shellLayout;

  useEffect(() => {
    syncShellLayoutCssVars(shellLayout);
  }, [shellLayout]);

  // Keep open non-maximized windows clear of the active dock/top bar whenever dockEdge, floating, or shellMode changes
  useEffect(() => {
    const wa = shellLayout.snapWorkArea;
    setWindows((ws) => {
      let changed = false;
      const next = ws.map((w) => {
        if (w.maximized || w.closed) return w;
        const clampedW = Math.max(Math.min(320, wa.width), Math.min(wa.width, Math.round(w.width)));
        const clampedH = Math.max(Math.min(220, wa.height), Math.min(wa.height, Math.round(w.height)));
        const maxX = Math.max(wa.x, wa.x + wa.width - clampedW);
        const maxY = Math.max(wa.y, wa.y + wa.height - clampedH);
        const nextX = Math.max(wa.x, Math.min(maxX, Math.round(w.x)));
        const nextY = Math.max(wa.y, Math.min(maxY, Math.round(w.y)));
        if (
          nextX === w.x &&
          nextY === w.y &&
          clampedW === w.width &&
          clampedH === w.height
        ) {
          return w;
        }
        changed = true;
        return { ...w, x: nextX, y: nextY, width: clampedW, height: clampedH };
      });
      return changed ? next : ws;
    });
  }, [shellLayout.dockEdge, shellLayout.floating, shellMode, shellLayout.snapWorkArea]);

  const [startOpen, setStartOpen] = useState(false);
  const [startMenuAnchor, setStartMenuAnchor] = useState<StartMenuAnchor | null>(null);

  // Step 11-4: Reset open Start/Launcher state & stale anchor immediately when switching shellMode
  useEffect(() => {
    setStartOpen(false);
    setStartMenuAnchor(null);
  }, [shellMode]);

  const [installedApps, setInstalledApps] = useState<InstalledApp[]>(() => {
    const loaded = loadPersisted<InstalledApp[]>(LS_APPS_KEY, []);
    return loaded.filter(
      (a) =>
        a.id !== 'sysmon' &&
        a.appId !== 'sysmon' &&
        a.id !== 'glassword' &&
        a.appId !== 'glassword'
    );
  });

  const [installedThemeIds, setInstalledThemeIds] = useState<string[]>(() =>
    loadPersisted<string[]>(LS_THEMES_KEY, ['win11-mica', 'vista-aero', 'xp-luna'])
  );
  const [currentThemeId, setCurrentThemeId] = useState<string | null>(() =>
    loadPersisted<string | null>(LS_CURRENT_THEME_KEY, 'win11-mica')
  );

  const [calendarTasks, setCalendarTasks] = useState<CalendarTask[]>(() =>
    loadPersisted<CalendarTask[]>(LS_TASKS_KEY, INITIAL_TASKS)
  );

  // Dynamic Island state & trigger
  const [dynamicIslandEvent, setDynamicIslandEvent] = useState<{ title: string; subtitle?: string; icon?: string } | null>(null);
  const dynamicIslandTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerDynamicIsland = useCallback((title: string, subtitle?: string, icon?: string, durationMs = 4500) => {
    setDynamicIslandEvent({ title, subtitle, icon });
    if (dynamicIslandTimer.current) clearTimeout(dynamicIslandTimer.current);
    dynamicIslandTimer.current = setTimeout(() => {
      setDynamicIslandEvent(null);
    }, durationMs);
  }, []);

  // Android Quick Settings & Mobile Controls
  const [androidQuickSettings, setAndroidQuickSettings] = useState({
    wifi: true,
    bluetooth: false,
    flashlight: false,
    airplane: false,
    batterySaver: false,
    doNotDisturb: false,
  });
  const androidQuickRef = useRef(androidQuickSettings);
  androidQuickRef.current = androidQuickSettings;
  const [volume, setVolume] = useState<number>(persistedSettings.volume ?? 80);
  const [brightness, setBrightness] = useState<number>(persistedSettings.brightness ?? 95);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(persistedSettings.soundEnabled ?? true);

  const toggleAndroidQuick = useCallback((key: 'wifi' | 'bluetooth' | 'flashlight' | 'airplane' | 'batterySaver' | 'doNotDisturb') => {
    const nextVal = !androidQuickRef.current[key];
    setAndroidQuickSettings((prev) => ({ ...prev, [key]: !prev[key] }));
    triggerDynamicIsland(`${key.toUpperCase()} ${nextVal ? 'Enabled' : 'Disabled'}`, 'Quick Settings', 'SlidersHorizontal');
  }, [triggerDynamicIsland]);

  const [locked, setLocked] = useState(false);
  const [autoLockMinutes, setAutoLockMinutes] = useState<number>(
    typeof persistedSettings.autoLockMinutes === 'number' ? persistedSettings.autoLockMinutes : 5
  );
  const [wakeLockState, setWakeLockState] = useState<WakeLockRuntimeState>(() =>
    wakeLockManager.getState()
  );

  useEffect(() => {
    return wakeLockManager.subscribe(setWakeLockState);
  }, []);

  // Suspend Screen Wake Lock while OS is manually locked; re-acquire automatically on unlock if reasons remain
  useEffect(() => {
    wakeLockManager.setSuspended(locked);
  }, [locked]);

  // Hook GlobalAudioManager playback for audio-only Wake Lock ('music', default OFF in WakeLockPolicy)
  useEffect(() => {
    let musicHeld = false;
    const unsub = globalAudio.subscribe((st) => {
      const playing = Boolean(st.isPlaying);
      if (playing && !musicHeld) {
        musicHeld = true;
        wakeLockManager.acquire('music');
      } else if (!playing && musicHeld) {
        musicHeld = false;
        wakeLockManager.release('music');
      }
    });
    return () => {
      unsub();
      if (musicHeld) {
        musicHeld = false;
        wakeLockManager.release('music');
      }
    };
  }, []);

  const acquireWakeLock = useCallback((reason: WakeLockReason) => {
    wakeLockManager.acquire(reason);
  }, []);

  const releaseWakeLock = useCallback((reason: WakeLockReason) => {
    wakeLockManager.release(reason);
  }, []);

  const setWakeLockManualHold = useCallback((hold: boolean) => {
    wakeLockManager.setManualHold(hold);
  }, []);

  const updateWakeLockPolicy = useCallback((patch: Partial<WakeLockPolicy>) => {
    wakeLockManager.setPolicy(patch);
  }, []);

  const retryWakeLock = useCallback(async () => {
    await wakeLockManager.retryAcquire();
  }, []);

  const [lockScreenStyle, setLockScreenStyle] = useState<LockScreenStyle>(
    (persistedSettings.lockScreenStyle as LockScreenStyle) ?? 'hyperos3'
  );
  const [touchMode, setTouchMode] = useState<boolean>(persistedSettings.touchMode === true);
  const [user, setUserState] = useState<UserProfile | null>(
    (persistedSettings.user as (UserProfile & { pin?: string; password?: string }) | undefined) ?? null
  );
  const [showWelcome, setWelcome] = useState(false);

  // Proactive boot-time secret hygiene:
  // 1. Migrate & purge legacy plaintext AI keys (gemini_api_key / glassium_ai_key) immediately on boot.
  // 2. Purge legacy GlassBlox raw session cookies / deprecated WASM session keys on OS boot
  //    even if the user never opens GlassBlox.
  useEffect(() => {
    loadAIProviderConfig();
    purgeLegacyGlassbloxSessions();
  }, []);

  // 2. Proactively migrate any legacy PIN to local salted hash storage and strip legacy `pin` / `password`
  //    from `user` so neither localStorage settings JSON nor cloud sync ever holds credentials.
  useEffect(() => {
    let cancelled = false;
    void migrateLegacyCredentialsOnBoot(
      user as (UserProfile & { pin?: string; password?: string }) | null
    ).then((res) => {
      if (cancelled) return;
      if (res.changed) {
        setUserState(res.nextUser);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const [setupWizardActive, setSetupWizardActive] = useState<boolean>(() => {
    try {
      return !localStorage.getItem('glassium_setup_completed') || !persistedSettings.user;
    } catch {
      return true;
    }
  });

  // Notifications State & Initial Seed
  const [notifications, setNotifications] = useState<NotificationItem[]>(() => [
    {
      id: 'notif-welcome',
      title: 'GlassiumOS 6',
      message: 'GlassiumOS 6 (Glasispect UI) desktop environment is ready.',
      time: 'Just now',
      app: 'System',
      icon: 'Shield',
      unread: true,
      timestamp: Date.now(),
    },
    {
      id: 'notif-driver',
      title: 'GlasispectUI Compositor',
      message: 'Translucent liquid glass layers and dynamic accent sync are active.',
      time: '1 min ago',
      app: 'Settings',
      icon: 'Monitor',
      unread: false,
      timestamp: Date.now() - 60000,
    },
  ]);

  const addNotification = useCallback((n: Omit<NotificationItem, 'id' | 'timestamp'>) => {
    const newNotif: NotificationItem = {
      ...n,
      icon: n.icon || 'Bell',
      id: 'notif-' + Date.now() + '-' + Math.random().toString(36).substr(2, 4),
      timestamp: Date.now(),
      unread: true,
    };
    setNotifications((prev) => [newNotif, ...prev]);
  }, []);

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  // OTA System Update check & Super Island / Notification Center alerts
  const [otaStatus, setOtaStatus] = useState<OtaCheckResult | null>(null);
  const otaNotifiedRef = useRef<boolean>(false);

  const refreshOtaStatus = useCallback(async () => {
    const result = await checkForOtaUpdate();
    setOtaStatus(result);
    return result;
  }, []);

  useEffect(() => {
    let cancelled = false;
    const isJaStartup = language === 'ja';

    try {
      if (localStorage.getItem(LS_OTA_UPDATED_FLAG_KEY) === 'true') {
        localStorage.removeItem(LS_OTA_UPDATED_FLAG_KEY);
        addNotification({
          title: isJaStartup ? 'アップデート完了' : 'Update Complete',
          message: isJaStartup
            ? `GlassiumOS 6 (v${CURRENT_OS_VERSION}) の適用が完了しました。`
            : `Updated cleanly to GlassiumOS 6 (v${CURRENT_OS_VERSION}).`,
          time: isJaStartup ? 'たった今' : 'Just now',
          app: isJaStartup ? 'システム' : 'System',
          icon: 'CheckCircle2',
        });
      }
    } catch {
      // ignore
    }

    const isAiStudioPreview =
      typeof window !== 'undefined' && /^ais-(dev|pre)-.*\.run\.app$/i.test(window.location.hostname);
    if (isAiStudioPreview) {
      return;
    }

    const timer = window.setTimeout(async () => {
      const result = await checkForOtaUpdate();
      if (cancelled) return;
      setOtaStatus(result);
      if (result.updateAvailable && !otaNotifiedRef.current) {
        otaNotifiedRef.current = true;
        const targetVer = result.remote?.version || CURRENT_OS_VERSION;
        const targetBuild = result.remote?.build ?? result.currentBuild;
        const alertTitle = isJaStartup
          ? '新しいシステムアップデートが利用可能です'
          : 'A new system update is available';
        const alertSubtitle = `v${targetVer} · Build ${targetBuild}`;
        triggerDynamicIsland(alertTitle, alertSubtitle, 'Download', 8500);
        addNotification({
          title: alertTitle,
          message: isJaStartup
            ? `GlassiumOS v${targetVer} (Build ${targetBuild}) が利用可能です。設定の「システムアップデート」から今すぐ再起動して適用できます。`
            : `GlassiumOS v${targetVer} (Build ${targetBuild}) is ready. Open System Update in Settings to restart and apply.`,
          time: isJaStartup ? 'たった今' : 'Just now',
          app: isJaStartup ? 'システム' : 'System',
          appId: 'settings',
          icon: 'Download',
        });
      }
    }, 1200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [addNotification, language, triggerDynamicIsland]);

  // System Flyouts State
  const [widgetsOpen, setWidgetsOpen] = useState(false);
  const toggleWidgets = useCallback(() => setWidgetsOpen((v) => !v), []);

  const [copilotOpen, setCopilotOpen] = useState(false);
  const toggleCopilot = useCallback(() => setCopilotOpen((v) => !v), []);

  const [controlCenterOpen, setControlCenterOpen] = useState(false);
  const toggleControlCenter = useCallback(() => setControlCenterOpen((v) => !v), []);

  const [launchpadOpen, setLaunchpadOpen] = useState(false);
  const toggleLaunchpad = useCallback(() => setLaunchpadOpen((v) => !v), []);

  const setTheme = useCallback((t: Theme) => {
    setThemeModeState((prev) => {
      if (prev === 'dynamic' || prev === 'dynamic-dark' || prev === 'dynamic-light') {
        return t === 'dark' ? 'dynamic-dark' : 'dynamic-light';
      }
      return t;
    });
    setThemeState(t);
    setQuickSettings((q) => ({ ...q, darkMode: t === 'dark' }));
  }, []);

  const setThemeMode = useCallback((m: ThemeMode) => {
    setThemeModeState(m);
    if (m === 'dark' || m === 'light') {
      setThemeState(m);
      setQuickSettings((q) => ({ ...q, darkMode: m === 'dark' }));
    } else if (m === 'dynamic-dark') {
      setThemeState('dark');
      setQuickSettings((q) => ({ ...q, darkMode: true }));
    } else if (m === 'dynamic-light') {
      setThemeState('light');
      setQuickSettings((q) => ({ ...q, darkMode: false }));
    }
  }, []);

  // Listen to dynamic world & Bing wallpaper updates so Dynamic Theme & Accent Color react immediately
  useEffect(() => {
    const onWorldUpdate = () => setDynamicWorldTick((t) => t + 1);
    window.addEventListener('glassium-dynamic-world-change', onWorldUpdate);
    window.addEventListener('glasis-dynamic-env-changed', onWorldUpdate);
    window.addEventListener('glassium-desktop-bing-changed', onWorldUpdate);
    return () => {
      window.removeEventListener('glassium-dynamic-world-change', onWorldUpdate);
      window.removeEventListener('glasis-dynamic-env-changed', onWorldUpdate);
      window.removeEventListener('glassium-desktop-bing-changed', onWorldUpdate);
    };
  }, []);

  // Surface localStorage quota pruning & write failures visibly instead of failing silently
  useEffect(() => {
    const onStorageGuard = (e: Event) => {
      const detail = (e as CustomEvent<StorageGuardEventDetail>).detail;
      if (!detail) return;
      const isJaNow = language === 'ja';
      const sizeLabel = formatStorageBytes(detail.bytes);
      if (detail.kind === 'pruned') {
        const msg = isJaNow
          ? `保存容量が上限に近づいたため、古い履歴（${detail.prunedKeys.length}件の領域）を自動整理して「${detail.key}」（${sizeLabel}）を保存しました。`
          : `Storage was nearly full. Older history (${detail.prunedKeys.length} stores) was trimmed to save "${detail.key}" (${sizeLabel}).`;
        addNotification({
          title: isJaNow ? 'ストレージを自動整理しました' : 'Storage Auto-Trimmed',
          message: msg,
          time: isJaNow ? 'たった今' : 'Just now',
          app: isJaNow ? 'ストレージ' : 'Storage',
          icon: 'HardDrive',
        });
        triggerDynamicIsland(
          isJaNow ? 'ストレージを自動整理' : 'Storage Auto-Trimmed',
          isJaNow ? '古い履歴を整理して保存しました' : 'Trimmed old history to save',
          'HardDrive',
          3800
        );
      } else {
        const msg = isJaNow
          ? detail.quotaExceeded
            ? `容量上限を超えたため「${detail.key}」（${sizeLabel}）を保存できませんでした。設定 → システムのストレージ項目から確認してください。`
            : `「${detail.key}」（${sizeLabel}）の保存に失敗しました: ${detail.reason}`
          : detail.quotaExceeded
          ? `Storage quota exceeded — could not save "${detail.key}" (${sizeLabel}). Check Settings → System → Storage.`
          : `Failed to save "${detail.key}" (${sizeLabel}): ${detail.reason}`;
        addNotification({
          title: isJaNow ? 'データの保存に失敗しました' : 'Storage Save Failed',
          message: msg,
          time: isJaNow ? 'たった今' : 'Just now',
          app: isJaNow ? 'ストレージ' : 'Storage',
          icon: 'AlertTriangle',
        });
        triggerDynamicIsland(
          isJaNow ? '保存容量不足' : 'Storage Full',
          isJaNow ? 'データの保存に失敗しました' : 'Failed to save data',
          'AlertTriangle',
          4800
        );
      }
    };
    window.addEventListener(STORAGE_GUARD_EVENT, onStorageGuard as EventListener);
    const onCloudSyncAlert = (e: Event) => {
      const detail = (e as CustomEvent<CloudSyncAlertDetail>).detail;
      if (!detail) return;
      const isJaNow = language === 'ja';
      const label = isJaNow ? detail.labelJa : detail.labelEn;
      addNotification({
        title: detail.offline
          ? isJaNow
            ? `オフライン動作中: ${label}`
            : `Offline Mode: ${label}`
          : isJaNow
          ? `クラウド同期エラー: ${label}`
          : `Cloud Sync Failed: ${label}`,
        message: detail.offline
          ? isJaNow
            ? 'ローカル保存で動作中です。再接続後に自動で同期します。'
            : 'Continuing locally. Will retry automatically once online.'
          : isJaNow
          ? `ローカルデータは保持されています（${detail.code}）。${detail.message}`
          : `Local data is safe (${detail.code}). ${detail.message}`,
        time: isJaNow ? 'たった今' : 'Just now',
        app: isJaNow ? 'クラウド同期' : 'Cloud Sync',
        icon: 'CloudOff',
      });
      if (!detail.offline) {
        triggerDynamicIsland(
          isJaNow ? '同期エラー' : 'Sync Failed',
          label,
          'AlertTriangle',
          4200
        );
      }
    };
    window.addEventListener(CLOUD_SYNC_ALERT_EVENT, onCloudSyncAlert as EventListener);
    return () => {
      window.removeEventListener(STORAGE_GUARD_EVENT, onStorageGuard as EventListener);
      window.removeEventListener(CLOUD_SYNC_ALERT_EVENT, onCloudSyncAlert as EventListener);
    };
  }, [addNotification, language, triggerDynamicIsland]);

  // Step 8-3: Safely auto-migrate custom wallpaper data URLs and virtual FS text bodies to IndexedDB
  // Only strips inline localStorage payload AFTER read-back verification succeeds.
  const idbMigrationStartedRef = useRef(false);
  useEffect(() => {
    if (idbMigrationStartedRef.current) return;
    idbMigrationStartedRef.current = true;
    let cancelled = false;
    void (async () => {
      const wpRes = await migrateCustomWallpapersToIdb(customWallpapers);
      if (!cancelled && wpRes.migratedCount > 0) {
        setCustomWallpapers(wpRes.hydratedList);
      } else if (!cancelled && wpRes.hydratedList.some((w, i) => w.dataUrl !== customWallpapers[i]?.dataUrl)) {
        setCustomWallpapers(wpRes.hydratedList);
      }

      const fsRes = await migrateFileSystemContentToIdb(fileSystem);
      if (!cancelled && fsRes.migratedCount > 0) {
        setFileSystem(fsRes.sanitizedTree);
      }

      const missingIds = await findMissingLocalFileIds(
        fsRes.migratedCount > 0 ? fsRes.sanitizedTree : fileSystem
      );

      if (!cancelled) {
        saveIdbMigrationStatus({
          lastRunAt: Date.now(),
          wallpapersMigrated: wpRes.migratedCount,
          wallpapersFailed: wpRes.failedCount,
          filesMigrated: fsRes.migratedCount,
          filesFailed: fsRes.failedCount,
          missingLocalFiles: missingIds.size,
          lastError: wpRes.lastError || fsRes.lastError,
        });
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Automatically sample custom wallpaper luminance and dominant vibrant color
  useEffect(() => {
    const customWp = customWallpapers.find((c) => c.id === selectedCustomId);
    if (!customWp) {
      setCustomWallpaperBright(false);
      setCustomWallpaperRgb(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;
        let totalLum = 0;
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let weightSum = 0;
        const count = data.length / 4;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          totalLum += lum;
          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const sat = maxC - minC;
          // Prefer saturated, non-extreme pixels for the extracted accent color
          const midToneFactor = lum > 25 && lum < 235 ? 1.5 : 0.4;
          const w = (sat + 18) * midToneFactor;
          rSum += r * w;
          gSum += g * w;
          bSum += b * w;
          weightSum += w;
        }
        const avgLum = totalLum / count;
        setCustomWallpaperBright(avgLum >= 128);
        if (weightSum > 0) {
          setCustomWallpaperRgb([
            Math.round(rSum / weightSum),
            Math.round(gSum / weightSum),
            Math.round(bSum / weightSum),
          ]);
        }
      } catch {
        setCustomWallpaperBright(false);
        setCustomWallpaperRgb(null);
      }
    };
    img.src = customWp.dataUrl;
    return () => {
      cancelled = true;
    };
  }, [customWallpapers, selectedCustomId]);

  // Sample live desktop 2D wallpaper canvas if available for genuine continuous dynamic color extraction
  useEffect(() => {
    if (selectedCustomId) {
      setLiveCanvasRgb(null);
      setLiveCanvasBright(null);
      return;
    }
    const sampleDesktopCanvas = () => {
      try {
        const canvases = document.querySelectorAll<HTMLCanvasElement>('canvas');
        for (let idx = 0; idx < canvases.length; idx++) {
          const c = canvases[idx];
          // Check if this is a full-bleed background canvas
          if (c.width >= 200 && c.height >= 150 && c.closest('.fixed.inset-0, .absolute.inset-0')) {
            const off = document.createElement('canvas');
            off.width = 16;
            off.height = 16;
            const ctx = off.getContext('2d');
            if (!ctx) continue;
            ctx.drawImage(c, 0, 0, 16, 16);
            const data = ctx.getImageData(0, 0, 16, 16).data;
            let rSum = 0;
            let gSum = 0;
            let bSum = 0;
            let wSum = 0;
            let totalLum = 0;
            let validCount = 0;
            for (let i = 0; i < data.length; i += 4) {
              const r = data[i];
              const g = data[i + 1];
              const b = data[i + 2];
              const a = data[i + 3];
              if (a < 32) continue;
              const lum = 0.299 * r + 0.587 * g + 0.114 * b;
              totalLum += lum;
              validCount += 1;
              const sat = Math.max(r, g, b) - Math.min(r, g, b);
              const toneWeight = lum > 18 && lum < 240 ? 1.6 : 0.35;
              const w = (sat * 1.4 + 12) * toneWeight;
              rSum += r * w;
              gSum += g * w;
              bSum += b * w;
              wSum += w;
            }
            if (wSum > 50 && validCount > 0) {
              setLiveCanvasBright(totalLum / validCount >= 128);
              setLiveCanvasRgb([
                Math.round(rSum / wSum),
                Math.round(gSum / wSum),
                Math.round(bSum / wSum),
              ]);
              return;
            }
          }
        }
      } catch {
        // WebGL without preserveDrawingBuffer or tainted canvas - fallback to continuous palette math
      }
      setLiveCanvasRgb(null);
      setLiveCanvasBright(null);
    };

    const t1 = window.setTimeout(sampleDesktopCanvas, 350);
    const interval = window.setInterval(sampleDesktopCanvas, 4000);
    return () => {
      window.clearTimeout(t1);
      window.clearInterval(interval);
    };
  }, [wallpaper, auroraColor, nebulaPreset, selectedCustomId, dynamicWorldTick]);

  // Continuous 24-bit RGB extraction from active wallpaper (never snaps to the 6 preset colors)
  const wallpaperBaseRgb = useMemo<[number, number, number]>(() => {
    void dynamicWorldTick;

    const parseHex = (hexStr: string): [number, number, number] | null => {
      const clean = hexStr.trim().replace(/^#/, '');
      if (/^[0-9a-fA-F]{3}$/.test(clean)) {
        return [
          parseInt(clean[0] + clean[0], 16),
          parseInt(clean[1] + clean[1], 16),
          parseInt(clean[2] + clean[2], 16),
        ];
      }
      if (/^[0-9a-fA-F]{6}$/.test(clean)) {
        return [
          parseInt(clean.slice(0, 2), 16),
          parseInt(clean.slice(2, 4), 16),
          parseInt(clean.slice(4, 6), 16),
        ];
      }
      return null;
    };

    if (selectedCustomId && customWallpaperRgb) {
      return customWallpaperRgb;
    }

    if (liveCanvasRgb) {
      return liveCanvasRgb;
    }

    const AURORA_CONTINUOUS_RGB: Record<string, [number, number, number]> = {
      'golden-sparkle': [234, 168, 36],
      'amethyst-cyan-silk': [76, 146, 228],
      'abyssal-deep-ocean': [14, 138, 212],
      'polar-emerald-aurora': [18, 176, 138],
      'neon-cyber-dusk': [186, 68, 218],
      'crimson-rose-nebula': [214, 54, 96],
      'cyan-violet': [68, 132, 232],
      'emerald-sky': [32, 188, 146],
      'rose-gold': [232, 92, 108],
      'ocean-blue': [28, 132, 228],
      'sunset-magenta': [208, 52, 158],
      'solar-gold': [226, 152, 28],
      'arctic-ice': [88, 206, 238],
      'sakura-silk': [236, 118, 172],
      'cyber-grid': [32, 182, 216],
      'starlight-pulse': [118, 126, 238],
      'classic-aurora-orbs': [48, 154, 226],
      'classic-synthwave-sun': [218, 52, 114],
      'classic-deep-ocean': [24, 168, 162],
      'classic-matrix-rain': [28, 192, 118],
      'classic-galaxy-vortex': [132, 82, 236],
      'classic-crystal-net': [44, 166, 224],
      'classic-fireflies-forest': [156, 178, 42],
      'classic-plasma-nebula': [192, 64, 178],
    };

    const SPACE_CONTINUOUS_RGB: Record<string, [number, number, number]> = {
      gargantua: [224, 138, 32],
      ultraviolet: [154, 72, 236],
      indigo: [78, 118, 238],
      'cyan-quasar': [24, 188, 218],
      'solar-flare': [238, 92, 56],
    };

    if (wallpaper === 'bing') {
      const bingList = getCachedBingWallpapers();
      const bIdx = getDesktopBingIndex();
      const activeBing = bingList[bIdx % bingList.length] || bingList[0];
      return activeBing?.dominantRgb || [28, 92, 168];
    }

    if (wallpaper === 'dynamic-world') {
      const now = new Date();
      const m = now.getMonth() + 1;
      let season = m >= 3 && m <= 5 ? 'spring' : m >= 6 && m <= 8 ? 'summer' : m >= 9 && m <= 11 ? 'autumn' : 'winter';
      let eventMode = 'none';
      let weatherMode = 'auto';
      let timeMode = 'auto';
      let hour = now.getHours() + now.getMinutes() / 60;
      try {
        const raw =
          localStorage.getItem('glasis_dynamic_world_wallpaper_v1') ||
          localStorage.getItem('glasis_dynamic_env_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed.season && parsed.season !== 'auto') season = parsed.season;
          if (parsed.event && parsed.event !== 'auto') eventMode = parsed.event;
          if (parsed.weather && parsed.weather !== 'auto') weatherMode = parsed.weather;
          if (parsed.timeOfDay && parsed.timeOfDay !== 'auto') timeMode = parsed.timeOfDay;
          if (parsed.timeOfDay === 'dawn') hour = 6.2;
          else if (parsed.timeOfDay === 'day') hour = 12.5;
          else if (parsed.timeOfDay === 'dusk') hour = 17.8;
          else if (parsed.timeOfDay === 'night') hour = 22.0;
        }
      } catch {
        // ignore
      }

      // Continuous interpolation between time-of-day sky colors + season/weather tint
      const lerpRgb = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [
        Math.round(a[0] + (b[0] - a[0]) * t),
        Math.round(a[1] + (b[1] - a[1]) * t),
        Math.round(a[2] + (b[2] - a[2]) * t),
      ];

      let skyRgb: [number, number, number] = [42, 162, 228];
      if (timeMode === 'dawn' || (timeMode === 'auto' && hour >= 5 && hour < 8)) {
        const t = timeMode === 'dawn' ? 0.5 : (hour - 5) / 3;
        skyRgb = lerpRgb([198, 86, 158], [244, 152, 108], Math.max(0, Math.min(1, t)));
      } else if (timeMode === 'dusk' || (timeMode === 'auto' && hour >= 16.5 && hour < 19.5)) {
        const t = timeMode === 'dusk' ? 0.5 : (hour - 16.5) / 3;
        skyRgb = lerpRgb([242, 124, 54], [138, 68, 172], Math.max(0, Math.min(1, t)));
      } else if (timeMode === 'night' || (timeMode === 'auto' && (hour >= 19.5 || hour < 5))) {
        skyRgb = [78, 96, 208];
      } else {
        const t = timeMode === 'day' ? 0.5 : Math.abs(hour - 12.5) / 4.5;
        skyRgb = lerpRgb([32, 168, 236], [64, 142, 224], Math.max(0, Math.min(1, t)));
      }

      const seasonTint: Record<string, [number, number, number]> = {
        spring: [238, 122, 176],
        summer: [22, 186, 214],
        autumn: [228, 134, 42],
        winter: [92, 178, 244],
      };
      let blended = lerpRgb(skyRgb, seasonTint[season] || [56, 189, 248], 0.42);

      if (eventMode === 'halloween') blended = lerpRgb(blended, [238, 108, 28], 0.65);
      else if (eventMode === 'christmas') blended = lerpRgb(blended, [26, 178, 118], 0.65);
      else if (eventMode === 'newyear') blended = lerpRgb(blended, [232, 164, 38], 0.65);
      else if (eventMode === 'tanabata') blended = lerpRgb(blended, [72, 178, 242], 0.65);

      if (weatherMode === 'Aurora') blended = lerpRgb(blended, [34, 204, 152], 0.6);
      else if (weatherMode === 'Thunderstorm') blended = lerpRgb(blended, [148, 92, 232], 0.6);
      else if (weatherMode === 'Rainy' || weatherMode === 'HeavyRain') blended = lerpRgb(blended, [48, 144, 208], 0.55);
      else if (weatherMode === 'Snow' || weatherMode === 'Blizzard') blended = lerpRgb(blended, [122, 182, 246], 0.55);
      else if (weatherMode === 'SakuraBlizzard') blended = lerpRgb(blended, [242, 126, 184], 0.65);
      else if (weatherMode === 'AutumnGale') blended = lerpRgb(blended, [232, 128, 38], 0.65);

      return blended;
    }

    if (wallpaper === 'live2d') {
      return AURORA_CONTINUOUS_RGB[auroraColor] || [56, 172, 224];
    }

    if (wallpaper === 'space') {
      return SPACE_CONTINUOUS_RGB[nebulaPreset] || [124, 86, 228];
    }

    // Parse actual hex stops from WALLPAPERS[wallpaper] gradient instead of snapping to presets
    const wpDef = WALLPAPERS[wallpaper];
    if (wpDef) {
      const hexMatches = `${wpDef.preview} ${wpDef.style}`.match(/#[0-9a-fA-F]{6}/g);
      if (hexMatches && hexMatches.length > 0) {
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let wSum = 0;
        for (const h of hexMatches) {
          const rgb = parseHex(h);
          if (!rgb) continue;
          const sat = Math.max(rgb[0], rgb[1], rgb[2]) - Math.min(rgb[0], rgb[1], rgb[2]);
          const w = sat + 24;
          rSum += rgb[0] * w;
          gSum += rgb[1] * w;
          bSum += rgb[2] * w;
          wSum += w;
        }
        if (wSum > 0) {
          return [Math.round(rSum / wSum), Math.round(gSum / wSum), Math.round(bSum / wSum)];
        }
      }
    }

    return [56, 189, 248];
  }, [selectedCustomId, customWallpaperRgb, liveCanvasRgb, wallpaper, auroraColor, nebulaPreset, dynamicWorldTick]);

  // Determine whether the current background/wallpaper tone is closer to White (bright) or Black (dark)
  const isWallpaperBright = useMemo<boolean>(() => {
    void dynamicWorldTick;
    if (selectedCustomId) {
      return customWallpaperBright;
    }
    if (liveCanvasBright !== null) {
      return liveCanvasBright;
    }
    if (wallpaper === 'dynamic-world') {
      const now = new Date();
      let hour = now.getHours() + now.getMinutes() / 60;
      let weatherMode = 'auto';
      try {
        const raw =
          localStorage.getItem('glasis_dynamic_world_wallpaper_v1') ||
          localStorage.getItem('glasis_dynamic_env_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed.weather && parsed.weather !== 'auto') weatherMode = parsed.weather;
          if (parsed.timeOfDay === 'dawn') hour = 6.5;
          else if (parsed.timeOfDay === 'day') hour = 12.5;
          else if (parsed.timeOfDay === 'dusk') hour = 18.2;
          else if (parsed.timeOfDay === 'night') hour = 22.0;
        }
      } catch {
        // ignore
      }
      if (weatherMode === 'Thunderstorm' || weatherMode === 'Aurora') return false;
      return hour >= 6.0 && hour < 17.5;
    }
    if (WALLPAPERS[wallpaper]?.isBright !== undefined) {
      return Boolean(WALLPAPERS[wallpaper]?.isBright);
    }
    const [r, g, b] = wallpaperBaseRgb;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    return lum >= 132;
  }, [selectedCustomId, customWallpaperBright, liveCanvasBright, wallpaper, wallpaperBaseRgb, dynamicWorldTick]);

  // Sync theme when themeMode is:
  // - 'dark' / 'light' (Fixed Dark / Light)
  // - 'dynamic' (Unified Dynamic: auto-detects Black vs White base from background tone)
  // - 'dynamic-dark' / 'dynamic-light' (Dynamic with manual Black / White base override)
  // - 'system' (OS連動: strictly follows prefers-color-scheme)
  // - 'sunset-sunrise' (時間連動: strictly follows clock time 06:00-17:59 Light / 18:00-05:59 Dark)
  useEffect(() => {
    if (themeMode === 'dark' || themeMode === 'light') {
      setThemeState(themeMode);
      setQuickSettings((q) => ({ ...q, darkMode: themeMode === 'dark' }));
      return;
    }

    if (themeMode === 'dynamic-dark') {
      setThemeState('dark');
      setQuickSettings((q) => ({ ...q, darkMode: true }));
      return;
    }

    if (themeMode === 'dynamic-light') {
      setThemeState('light');
      setQuickSettings((q) => ({ ...q, darkMode: false }));
      return;
    }

    if (themeMode === 'dynamic') {
      // Background closer to white -> White ('light') base; closer to black -> Black ('dark') base
      const resolved: Theme = isWallpaperBright ? 'light' : 'dark';
      setThemeState(resolved);
      setQuickSettings((q) => ({ ...q, darkMode: resolved === 'dark' }));
      return;
    }

    if (themeMode === 'system') {
      if (typeof window === 'undefined' || !window.matchMedia) return;
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const applySystemPreference = (isDark: boolean) => {
        const resolved: Theme = isDark ? 'dark' : 'light';
        setThemeState(resolved);
        setQuickSettings((q) => ({ ...q, darkMode: isDark }));
      };
      applySystemPreference(mq.matches);
      const handler = (e: MediaQueryListEvent) => applySystemPreference(e.matches);
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }

    if (themeMode === 'sunset-sunrise') {
      const computeTimeTheme = () => {
        const now = new Date();
        const hour = now.getHours() + now.getMinutes() / 60;
        // 06:00 to 17:59 -> Light mode; 18:00 to 05:59 -> Dark mode
        const isDaylight = hour >= 6.0 && hour < 18.0;
        const resolved: Theme = isDaylight ? 'light' : 'dark';
        setThemeState(resolved);
        setQuickSettings((q) => ({ ...q, darkMode: resolved === 'dark' }));
      };
      computeTimeTheme();
      const timer = setInterval(computeTimeTheme, 30000);
      return () => clearInterval(timer);
    }
  }, [themeMode, isWallpaperBright]);

  // Compute resolved accent color (supports 'dynamic', preset IDs, OR any arbitrary '#rrggbb' hex color)
  const { resolvedAccentHex, resolvedAccentRgb } = useMemo(() => {
    const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    const parseArbitraryHex = (raw: string): [number, number, number] | null => {
      const clean = raw.trim().replace(/^#/, '');
      if (/^[0-9a-fA-F]{3}$/.test(clean)) {
        return [
          parseInt(clean[0] + clean[0], 16),
          parseInt(clean[1] + clean[1], 16),
          parseInt(clean[2] + clean[2], 16),
        ];
      }
      if (/^[0-9a-fA-F]{6}$/.test(clean)) {
        return [
          parseInt(clean.slice(0, 2), 16),
          parseInt(clean.slice(2, 4), 16),
          parseInt(clean.slice(4, 6), 16),
        ];
      }
      return null;
    };

    if (accentColor !== 'dynamic') {
      if (accentColor.startsWith('#')) {
        const customRgb = parseArbitraryHex(accentColor);
        if (customRgb) {
          const [cr, cg, cb] = customRgb;
          return {
            resolvedAccentHex: `#${toHex(cr)}${toHex(cg)}${toHex(cb)}`,
            resolvedAccentRgb: `${cr}, ${cg}, ${cb}`,
          };
        }
      }
      const preset = ACCENT_COLOR_PRESETS.find((p) => p.id === accentColor);
      if (preset) {
        return { resolvedAccentHex: preset.hex, resolvedAccentRgb: preset.rgb };
      }
    }

    // Dynamic accent color: extracted from wallpaperBaseRgb
    let [r, g, b] = wallpaperBaseRgb;
    const avg = (r + g + b) / 3;
    r = Math.round(avg + (r - avg) * 1.28);
    g = Math.round(avg + (g - avg) * 1.28);
    b = Math.round(avg + (b - avg) * 1.28);

    if (theme === 'dark') {
      r = Math.min(255, Math.max(36, Math.round(r * 0.9 + 30)));
      g = Math.min(255, Math.max(36, Math.round(g * 0.9 + 30)));
      b = Math.min(255, Math.max(36, Math.round(b * 0.9 + 30)));
    } else {
      r = Math.min(220, Math.max(12, Math.round(r * 0.82)));
      g = Math.min(220, Math.max(12, Math.round(g * 0.82)));
      b = Math.min(220, Math.max(12, Math.round(b * 0.82)));
    }

    return {
      resolvedAccentHex: `#${toHex(r)}${toHex(g)}${toHex(b)}`,
      resolvedAccentRgb: `${r}, ${g}, ${b}`,
    };
  }, [accentColor, wallpaperBaseRgb, theme]);

  // Active OS-wide theme RGB for Dynamic mode ONLY (combines customThemeHex or continuous wallpaperBaseRgb — NEVER hijacked by accentColor!)
  const activeThemeRgb = useMemo<[number, number, number]>(() => {
    const parseHex = (raw: string): [number, number, number] | null => {
      const clean = raw.trim().replace(/^#/, '');
      if (/^[0-9a-fA-F]{6}$/.test(clean)) {
        return [
          parseInt(clean.slice(0, 2), 16),
          parseInt(clean.slice(2, 4), 16),
          parseInt(clean.slice(4, 6), 16),
        ];
      }
      return null;
    };
    if (customThemeHex) {
      const parsed = parseHex(customThemeHex);
      if (parsed) return parsed;
    }
    return wallpaperBaseRgb;
  }, [customThemeHex, wallpaperBaseRgb]);

  // Sync CSS variables & data attributes with custom slider, theme, wallpaper tone, OS-wide theme surface, and Liquid Glass tint
  useEffect(() => {
    const root = document.documentElement;
    const isDynamicSurface =
      themeMode === 'dynamic' || themeMode === 'dynamic-dark' || themeMode === 'dynamic-light';

    const parseHexRgb = (raw: string, fallback: [number, number, number]): [number, number, number] => {
      const clean = raw.trim().replace(/^#/, '');
      if (/^[0-9a-fA-F]{6}$/.test(clean)) {
        return [
          parseInt(clean.slice(0, 2), 16),
          parseInt(clean.slice(2, 4), 16),
          parseInt(clean.slice(4, 6), 16),
        ];
      }
      return fallback;
    };

    root.setAttribute('data-theme', theme);
    root.setAttribute('data-theme-mode', isDynamicSurface ? 'dynamic' : theme);
    root.setAttribute('data-accent', accentColor);
    root.setAttribute('data-ui-style', uiStyle);
    root.setAttribute('data-shell-mode', shellMode);
    root.setAttribute('data-design-engine', designEngine);
    root.setAttribute('data-wallpaper-tone', isWallpaperBright ? 'bright' : 'dark');
    root.setAttribute('data-lite-mode', liteMode ? 'true' : 'false');
    root.lang = language;
    root.style.setProperty('--os-accent', resolvedAccentHex);
    root.style.setProperty('--os-accent-rgb', resolvedAccentRgb);
    root.style.setProperty('--os-wallpaper-rgb', `${wallpaperBaseRgb[0]}, ${wallpaperBaseRgb[1]}, ${wallpaperBaseRgb[2]}`);

    const [tr, tg, tb] = activeThemeRgb;
    root.style.setProperty('--os-theme-rgb', `${tr}, ${tg}, ${tb}`);

    root.style.setProperty('--theme-blur', liteMode ? '0px' : `${blurAmount}px`);
    root.style.setProperty('--theme-opacity', liteMode ? '0.96' : `${(100 - transparency) / 100}`);
    root.style.setProperty('--theme-radius', `${cornerRadius}px`);
    root.style.setProperty('--glass-curvature', liteMode ? '0px' : `${glassCurvature}px`);
    root.style.setProperty('--glass-specular', liteMode ? '0' : `${glassSpecular / 100}`);
    root.style.setProperty('--glass-wobble', liteMode ? '0' : `${glassWobble / 100}`);

    // Compute translucent alpha for genuine Liquid Glass windows (scaled by transparency slider)
    const glassScale = liteMode ? 0.96 : Math.max(0.28, Math.min(0.92, transparency / 100));

    if (!isDynamicSurface) {
      // Standard Dark Mode & Light Mode (including OS連動 and 時間連動):
      // Uses user-specified darkModeColorHex / lightModeColorHex completely independent of accentColor and wallpaper!
      if (theme === 'dark') {
        const [dr, dg, db] = parseHexRgb(darkModeColorHex, [11, 15, 25]);
        const er = Math.min(255, dr + 12);
        const eg = Math.min(255, dg + 14);
        const eb = Math.min(255, db + 20);
        const htr = Math.max(0, dr - 3);
        const htg = Math.max(0, dg - 3);
        const htb = Math.max(0, db - 4);
        const surfAlpha = Number((0.54 * (glassScale / 0.78)).toFixed(2));
        const elevAlpha = Number((0.62 * (glassScale / 0.78)).toFixed(2));
        const titleAlpha = Number((0.46 * (glassScale / 0.78)).toFixed(2));

        root.style.setProperty('--os-glass-tint-rgb', `${dr}, ${dg}, ${db}`);
        root.style.setProperty('--os-dynamic-surface', `rgba(${dr}, ${dg}, ${db}, ${Math.min(0.84, surfAlpha)})`);
        root.style.setProperty('--os-dynamic-surface-solid', `rgb(${dr}, ${dg}, ${db})`);
        root.style.setProperty('--os-dynamic-surface-elevated', `rgba(${er}, ${eg}, ${eb}, ${Math.min(0.86, elevAlpha)})`);
        root.style.setProperty('--os-dynamic-surface-panel', 'rgba(255, 255, 255, 0.06)');
        root.style.setProperty('--os-dynamic-surface-hover', 'rgba(255, 255, 255, 0.11)');
        root.style.setProperty('--os-dynamic-titlebar', `rgba(${htr}, ${htg}, ${htb}, ${Math.min(0.76, titleAlpha)})`);

        root.style.setProperty(
          '--os-glass-window-bg',
          `linear-gradient(135deg, rgba(255, 255, 255, 0.18) 0%, rgba(${dr}, ${dg}, ${db}, ${Math.min(0.76, surfAlpha)}) 46%, rgba(255, 255, 255, 0.10) 100%)`
        );
        root.style.setProperty(
          '--os-glass-taskbar-bg',
          `linear-gradient(135deg, rgba(255, 255, 255, 0.18) 0%, rgba(${dr}, ${dg}, ${db}, 0.62) 50%, rgba(255, 255, 255, 0.10) 100%)`
        );
        root.style.setProperty(
          '--os-glass-bg',
          `linear-gradient(135deg, rgba(255, 255, 255, 0.16) 0%, rgba(${dr}, ${dg}, ${db}, 0.48) 55%, rgba(255, 255, 255, 0.08) 100%)`
        );
        root.style.setProperty('--os-glass-border', 'rgba(255, 255, 255, 0.24)');
        root.style.setProperty('--os-glass-specular', 'rgba(255, 255, 255, 0.34)');
      } else {
        const [lr, lg, lb] = parseHexRgb(lightModeColorHex, [248, 250, 252]);
        const er = Math.min(255, lr + 5);
        const eg = Math.min(255, lg + 4);
        const eb = Math.min(255, lb + 3);
        const htr = Math.max(0, lr - 6);
        const htg = Math.max(0, lg - 6);
        const htb = Math.max(0, lb - 5);
        const surfAlpha = Number((0.64 * (glassScale / 0.78)).toFixed(2));
        const elevAlpha = Number((0.72 * (glassScale / 0.78)).toFixed(2));
        const titleAlpha = Number((0.56 * (glassScale / 0.78)).toFixed(2));

        root.style.setProperty('--os-glass-tint-rgb', `${lr}, ${lg}, ${lb}`);
        root.style.setProperty('--os-dynamic-surface', `rgba(${lr}, ${lg}, ${lb}, ${Math.min(0.88, surfAlpha)})`);
        root.style.setProperty('--os-dynamic-surface-solid', `rgb(${lr}, ${lg}, ${lb})`);
        root.style.setProperty('--os-dynamic-surface-elevated', `rgba(${er}, ${eg}, ${eb}, ${Math.min(0.90, elevAlpha)})`);
        root.style.setProperty('--os-dynamic-surface-panel', 'rgba(15, 23, 42, 0.05)');
        root.style.setProperty('--os-dynamic-surface-hover', 'rgba(15, 23, 42, 0.09)');
        root.style.setProperty('--os-dynamic-titlebar', `rgba(${htr}, ${htg}, ${htb}, ${Math.min(0.82, titleAlpha)})`);

        root.style.setProperty(
          '--os-glass-window-bg',
          `linear-gradient(135deg, rgba(255, 255, 255, 0.78) 0%, rgba(${lr}, ${lg}, ${lb}, ${Math.min(0.82, surfAlpha)}) 48%, rgba(255, 255, 255, 0.66) 100%)`
        );
        root.style.setProperty(
          '--os-glass-taskbar-bg',
          `linear-gradient(135deg, rgba(255, 255, 255, 0.84) 0%, rgba(${lr}, ${lg}, ${lb}, 0.72) 52%, rgba(255, 255, 255, 0.74) 100%)`
        );
        root.style.setProperty(
          '--os-glass-bg',
          `linear-gradient(135deg, rgba(255, 255, 255, 0.78) 0%, rgba(${lr}, ${lg}, ${lb}, 0.64) 55%, rgba(255, 255, 255, 0.68) 100%)`
        );
        root.style.setProperty('--os-glass-border', 'rgba(15, 23, 42, 0.16)');
        root.style.setProperty('--os-glass-specular', 'rgba(255, 255, 255, 0.92)');
      }
      return;
    }

    // Dynamic Mode ('dynamic' | 'dynamic-dark' | 'dynamic-light'):
    // Blends activeThemeRgb (wallpaper color) into Black base (when theme === 'dark') or White base (when theme === 'light')
    root.style.setProperty('--os-glass-tint-rgb', `${tr}, ${tg}, ${tb}`);
    const blendFactor = theme === 'dark' ? 0.30 : 0.18;
    const elevFactor = theme === 'dark' ? 0.38 : 0.14;
    const titleFactor = theme === 'dark' ? 0.26 : 0.20;

    if (theme === 'dark') {
      const sr = Math.round(6 * (1 - blendFactor) + tr * blendFactor);
      const sg = Math.round(9 * (1 - blendFactor) + tg * blendFactor);
      const sb = Math.round(16 * (1 - blendFactor) + tb * blendFactor);
      const er = Math.min(255, Math.round(16 * (1 - elevFactor) + tr * elevFactor));
      const eg = Math.min(255, Math.round(22 * (1 - elevFactor) + tg * elevFactor));
      const eb = Math.min(255, Math.round(34 * (1 - elevFactor) + tb * elevFactor));
      const htr = Math.round(4 * (1 - titleFactor) + tr * titleFactor);
      const htg = Math.round(6 * (1 - titleFactor) + tg * titleFactor);
      const htb = Math.round(12 * (1 - titleFactor) + tb * titleFactor);
      const surfAlpha = Number((0.56 * (glassScale / 0.78)).toFixed(2));
      const elevAlpha = Number((0.64 * (glassScale / 0.78)).toFixed(2));
      const titleAlpha = Number((0.48 * (glassScale / 0.78)).toFixed(2));

      root.style.setProperty('--os-dynamic-surface', `rgba(${sr}, ${sg}, ${sb}, ${Math.min(0.84, surfAlpha)})`);
      root.style.setProperty('--os-dynamic-surface-solid', `rgb(${sr}, ${sg}, ${sb})`);
      root.style.setProperty('--os-dynamic-surface-elevated', `rgba(${er}, ${eg}, ${eb}, ${Math.min(0.86, elevAlpha)})`);
      root.style.setProperty('--os-dynamic-surface-panel', `rgba(${tr}, ${tg}, ${tb}, 0.12)`);
      root.style.setProperty('--os-dynamic-surface-hover', `rgba(${tr}, ${tg}, ${tb}, 0.18)`);
      root.style.setProperty('--os-dynamic-titlebar', `rgba(${htr}, ${htg}, ${htb}, ${Math.min(0.76, titleAlpha)})`);

      root.style.setProperty(
        '--os-glass-window-bg',
        `linear-gradient(135deg, rgba(${tr}, ${tg}, ${tb}, 0.26) 0%, rgba(${sr}, ${sg}, ${sb}, ${Math.min(0.74, surfAlpha)}) 48%, rgba(${tr}, ${tg}, ${tb}, 0.18) 100%)`
      );
      root.style.setProperty(
        '--os-glass-taskbar-bg',
        `linear-gradient(135deg, rgba(${tr}, ${tg}, ${tb}, 0.28) 0%, rgba(${htr}, ${htg}, ${htb}, 0.64) 52%, rgba(${tr}, ${tg}, ${tb}, 0.20) 100%)`
      );
      root.style.setProperty(
        '--os-glass-bg',
        `linear-gradient(135deg, rgba(${tr}, ${tg}, ${tb}, 0.22) 0%, rgba(${sr}, ${sg}, ${sb}, 0.54) 55%, rgba(${tr}, ${tg}, ${tb}, 0.14) 100%)`
      );
      root.style.setProperty('--os-glass-border', `rgba(${tr}, ${tg}, ${tb}, 0.36)`);
      root.style.setProperty('--os-glass-specular', `rgba(${Math.min(255, tr + 95)}, ${Math.min(255, tg + 95)}, ${Math.min(255, tb + 95)}, 0.34)`);
    } else {
      const sr = Math.round(252 * (1 - blendFactor) + tr * blendFactor);
      const sg = Math.round(253 * (1 - blendFactor) + tg * blendFactor);
      const sb = Math.round(255 * (1 - blendFactor) + tb * blendFactor);
      const er = Math.round(255 * (1 - elevFactor) + tr * elevFactor);
      const eg = Math.round(255 * (1 - elevFactor) + tg * elevFactor);
      const eb = Math.round(255 * (1 - elevFactor) + tb * elevFactor);
      const htr = Math.round(246 * (1 - titleFactor) + tr * titleFactor);
      const htg = Math.round(248 * (1 - titleFactor) + tg * titleFactor);
      const htb = Math.round(252 * (1 - titleFactor) + tb * titleFactor);
      const surfAlpha = Number((0.64 * (glassScale / 0.78)).toFixed(2));
      const elevAlpha = Number((0.72 * (glassScale / 0.78)).toFixed(2));
      const titleAlpha = Number((0.56 * (glassScale / 0.78)).toFixed(2));

      root.style.setProperty('--os-dynamic-surface', `rgba(${sr}, ${sg}, ${sb}, ${Math.min(0.86, surfAlpha)})`);
      root.style.setProperty('--os-dynamic-surface-solid', `rgb(${sr}, ${sg}, ${sb})`);
      root.style.setProperty('--os-dynamic-surface-elevated', `rgba(${er}, ${eg}, ${eb}, ${Math.min(0.88, elevAlpha)})`);
      root.style.setProperty('--os-dynamic-surface-panel', `rgba(${tr}, ${tg}, ${tb}, 0.10)`);
      root.style.setProperty('--os-dynamic-surface-hover', `rgba(${tr}, ${tg}, ${tb}, 0.16)`);
      root.style.setProperty('--os-dynamic-titlebar', `rgba(${htr}, ${htg}, ${htb}, ${Math.min(0.80, titleAlpha)})`);

      root.style.setProperty(
        '--os-glass-window-bg',
        `linear-gradient(135deg, rgba(${tr}, ${tg}, ${tb}, 0.22) 0%, rgba(${sr}, ${sg}, ${sb}, ${Math.min(0.78, surfAlpha)}) 48%, rgba(${tr}, ${tg}, ${tb}, 0.14) 100%)`
      );
      root.style.setProperty(
        '--os-glass-taskbar-bg',
        `linear-gradient(135deg, rgba(${tr}, ${tg}, ${tb}, 0.24) 0%, rgba(${htr}, ${htg}, ${htb}, 0.70) 52%, rgba(${tr}, ${tg}, ${tb}, 0.16) 100%)`
      );
      root.style.setProperty(
        '--os-glass-bg',
        `linear-gradient(135deg, rgba(${tr}, ${tg}, ${tb}, 0.18) 0%, rgba(${sr}, ${sg}, ${sb}, 0.62) 55%, rgba(${tr}, ${tg}, ${tb}, 0.12) 100%)`
      );
      root.style.setProperty('--os-glass-border', `rgba(${tr}, ${tg}, ${tb}, 0.30)`);
      root.style.setProperty('--os-glass-specular', `rgba(255, 255, 255, 0.90)`);
    }
  }, [theme, themeMode, accentColor, customThemeHex, darkModeColorHex, lightModeColorHex, activeThemeRgb, resolvedAccentHex, resolvedAccentRgb, wallpaperBaseRgb, language, uiStyle, shellMode, designEngine, isWallpaperBright, blurAmount, transparency, cornerRadius, glassCurvature, glassSpecular, glassWobble, liteMode]);

  // Persist Settings (strip inline dataUrl for custom wallpapers already verified in IndexedDB)
  useEffect(() => {
    const persistedWallpapers = customWallpapers.map((wp) =>
      wp.idbAssetId ? { id: wp.id, name: wp.name, dataUrl: '', idbAssetId: wp.idbAssetId } : wp
    );
    safeSetJson(LS_KEY, {
      uiStyle,
      wallpaper,
      customWallpapers: persistedWallpapers,
      selectedCustomId,
      theme,
      themeMode,
      accentColor,
      customThemeHex,
      darkModeColorHex,
      lightModeColorHex,
      language,
      desktopIconSize,
      gridSnapEnabled,
      shellMode,
      taskbarStyle,
      designEngine,
      autoHideTaskbar,
      nebulaPreset,
      blurAmount,
      cornerRadius,
      transparency,
      animSpeed,
      glassCurvature,
      glassSpecular,
      glassWobble,
      glassDispersion,
      glassNoise,
      auroraColor,
      auroraSpeed,
      auroraIntensity,
      auroraParticles,
      quickSettings,
      liteMode,
      taskbarAlign,
      user: sanitizeLocalUserProfile(
        user as (UserProfile & { pin?: string; password?: string }) | null
      ),
      lockScreenStyle,
      touchMode,
      volume,
      brightness,
      soundEnabled,
      autoLockMinutes,
    });
  }, [
    uiStyle,
    wallpaper,
    customWallpapers,
    selectedCustomId,
    theme,
    themeMode,
    accentColor,
    customThemeHex,
    darkModeColorHex,
    lightModeColorHex,
    language,
    desktopIconSize,
    gridSnapEnabled,
    shellMode,
    taskbarStyle,
    designEngine,
    autoHideTaskbar,
    nebulaPreset,
    blurAmount,
    cornerRadius,
    transparency,
    animSpeed,
    glassCurvature,
    glassSpecular,
    glassWobble,
    glassDispersion,
    glassNoise,
    auroraColor,
    auroraSpeed,
    auroraIntensity,
    auroraParticles,
    quickSettings,
    liteMode,
    taskbarAlign,
    user,
    lockScreenStyle,
    touchMode,
    volume,
    brightness,
    soundEnabled,
    autoLockMinutes,
  ]);

  // -------------------------------------------------------------------------
  // Step 11-5: Non-Secret Allowlist Shell Settings Account Sync (Firestore)
  // Syncs ONLY allowlisted non-secret UI/shell settings to `users/{uid}.settings`.
  // Explicitly NEVER syncs `liteMode`, PIN/passwords, API keys, tokens, or proxies.
  // -------------------------------------------------------------------------
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(() => auth.currentUser);
  const [shellSyncEnabled, setShellSyncEnabledState] = useState<boolean>(
    () => loadShellSyncMeta().enabled
  );
  const [shellSyncStatus, setShellSyncStatus] = useState<ShellSyncStatus>(() =>
    auth.currentUser
      ? loadShellSyncMeta().enabled
        ? 'syncing'
        : 'disabled'
      : 'signed-out'
  );
  const [shellLastSyncedAt, setShellLastSyncedAt] = useState<number | null>(
    () => loadShellSyncMeta().lastSyncedAt
  );
  const [shellSyncErrorCode, setShellSyncErrorCode] = useState<string | null>(null);
  const [externalSyncTick, setExternalSyncTick] = useState<number>(0);

  const applyingRemoteRef = useRef<boolean>(false);
  const initialRemoteHydratedRef = useRef<boolean>(false);
  const lastSyncedFingerprintRef = useRef<string | null>(null);
  const lastObservedLocalFpRef = useRef<string | null>(null);
  const localUpdatedAtRef = useRef<number>(loadShellSyncMeta().localUpdatedAt);
  const syncDebounceTimerRef = useRef<number | null>(null);

  const setShellSyncEnabled = useCallback((enabled: boolean) => {
    setShellSyncEnabledState(enabled);
    saveShellSyncMeta({ enabled });
    if (!enabled) {
      if (syncDebounceTimerRef.current !== null) {
        window.clearTimeout(syncDebounceTimerRef.current);
        syncDebounceTimerRef.current = null;
      }
      setShellSyncStatus(auth.currentUser ? 'disabled' : 'signed-out');
      setShellSyncErrorCode(null);
    } else if (!auth.currentUser) {
      setShellSyncStatus('signed-out');
    } else {
      setShellSyncStatus('syncing');
    }
  }, []);

  // Track Firebase Auth session state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      initialRemoteHydratedRef.current = false;
      lastSyncedFingerprintRef.current = null;
      setShellSyncErrorCode(null);
      if (!fbUser) {
        if (syncDebounceTimerRef.current !== null) {
          window.clearTimeout(syncDebounceTimerRef.current);
          syncDebounceTimerRef.current = null;
        }
        setShellSyncStatus('signed-out');
      } else {
        setShellSyncStatus(loadShellSyncMeta().enabled ? 'syncing' : 'disabled');
      }
    });
    return () => unsub();
  }, []);

  // Listen to dock pin changes & opt-in music taste changes outside React state
  useEffect(() => {
    const onExternalSettingChanged = () => {
      if (applyingRemoteRef.current) return;
      setExternalSyncTick((t) => t + 1);
    };
    window.addEventListener(DOCK_PINNED_APPS_EVENT_NAME, onExternalSettingChanged);
    window.addEventListener(MUSIC_SETTINGS_CHANGED_EVENT, onExternalSettingChanged);
    return () => {
      window.removeEventListener(DOCK_PINNED_APPS_EVENT_NAME, onExternalSettingChanged);
      window.removeEventListener(MUSIC_SETTINGS_CHANGED_EVENT, onExternalSettingChanged);
    };
  }, []);

  const buildCurrentSyncPayload = useCallback(
    (updatedAt: number): SyncedShellSettings => {
      const musicCfg = getMusicSettings();
      return buildSyncedShellSettingsPayload({
        updatedAt,
        shellMode,
        uiStyle,
        theme,
        accentColor,
        language,
        taskbarAlign,
        shellLayoutPersisted,
        dockPinnedApps: readDockPinnedAppsLocal(),
        musicTasteOptIn: musicCfg.tasteCloudSyncOptIn
          ? {
              tasteCloudSyncOptIn: true,
              tasteRerankEnabled: musicCfg.tasteRerankEnabled,
            }
          : undefined,
      });
    },
    [shellMode, uiStyle, theme, accentColor, language, taskbarAlign, shellLayoutPersisted]
  );

  const latestBuildPayloadRef = useRef(buildCurrentSyncPayload);
  latestBuildPayloadRef.current = buildCurrentSyncPayload;

  const latestUserRef = useRef(user);
  latestUserRef.current = user;

  const applyRemoteShellSettings = useCallback(
    (remote: SyncedShellSettings) => {
      applyingRemoteRef.current = true;
      try {
        setShellModeState(sanitizeShellMode(remote.shellMode, 'windows'));
        setUiStyleState(remote.uiStyle);
        try {
          localStorage.setItem('glassium-ui-style', JSON.stringify(remote.uiStyle));
        } catch {
          // ignore storage errors
        }
        setTheme(remote.theme);
        setAccentColor(remote.accentColor);
        setLanguage(remote.language);
        setTaskbarAlign(remote.taskbarAlign);

        const nextLayout: ShellLayoutPersisted = {
          dockEdge: remote.shellLayout.dockEdge,
          hideMode: remote.shellLayout.hideMode,
          floating: remote.shellLayout.floating,
          byMode: remote.shellLayout.byMode,
          migratedFromLegacy: true,
        };
        setShellLayoutPersisted(nextLayout);
        saveShellLayoutPersisted(nextLayout);

        if (remote.dockPinnedApps.length > 0) {
          writeDockPinnedAppsLocal(remote.dockPinnedApps);
        }

        if (remote.musicTaste?.tasteCloudSyncOptIn === true) {
          saveMusicSettings({
            tasteCloudSyncOptIn: true,
            tasteRerankEnabled: remote.musicTaste.tasteRerankEnabled,
          });
        }
      } finally {
        window.setTimeout(() => {
          applyingRemoteRef.current = false;
        }, 0);
      }
    },
    [setTheme, setLanguage]
  );

  const executePushToCloud = useCallback(
    async (targetUser: FirebaseUser, payload: SyncedShellSettings): Promise<boolean> => {
      const fp = getShellSettingsFingerprint(payload);
      setShellSyncStatus('syncing');
      const fallbackProfile = latestUserRef.current
        ? {
            name: latestUserRef.current.name,
            avatar: latestUserRef.current.avatar,
            email: latestUserRef.current.email,
          }
        : undefined;
      const res = await pushShellSettingsToCloud(targetUser, payload, fallbackProfile);
      if (res.ok) {
        lastSyncedFingerprintRef.current = fp;
        localUpdatedAtRef.current = payload.updatedAt;
        setShellLastSyncedAt(Date.now());
        setShellSyncErrorCode(null);
        setShellSyncStatus('synced');
        return true;
      }
      setShellSyncErrorCode(res.errorCode || 'sync-failed');
      setShellSyncStatus(res.offline ? 'offline' : 'error');
      return false;
    },
    []
  );

  // Step 8-4: Start/stop allowlisted cross-device domain sync (music library/history,
  // entertainment watchlist, and opt-in music taste events / AI conversations).
  useEffect(() => {
    if (!firebaseUser) {
      stopCloudSyncDomains();
      return;
    }
    startCloudSyncDomains(firebaseUser);
    return () => {
      stopCloudSyncDomains();
    };
  }, [firebaseUser]);

  // Subscribe to live Firestore `users/{uid}` updates when signed in & sync enabled
  useEffect(() => {
    if (!firebaseUser) {
      setShellSyncStatus('signed-out');
      return;
    }
    if (!shellSyncEnabled) {
      setShellSyncStatus('disabled');
      return;
    }

    let cancelled = false;
    setShellSyncStatus('syncing');

    const unsub = subscribeShellSettingsSync(
      firebaseUser.uid,
      (remote) => {
        if (cancelled) return;
        const localPayload = latestBuildPayloadRef.current(localUpdatedAtRef.current);
        const localFp = getShellSettingsFingerprint(localPayload);

        if (remote) {
          const remoteFp = getShellSettingsFingerprint(remote);
          if (remoteFp === localFp) {
            lastSyncedFingerprintRef.current = remoteFp;
            lastObservedLocalFpRef.current = localFp;
            initialRemoteHydratedRef.current = true;
            const syncedTs = Date.now();
            saveShellSyncMeta({ lastSyncedAt: syncedTs });
            setShellLastSyncedAt(syncedTs);
            setShellSyncErrorCode(null);
            setShellSyncStatus('synced');
            return;
          }

          if (remote.updatedAt >= localUpdatedAtRef.current) {
            // Remote wins (LWW) or fresh sign-in on device with no newer local edits
            applyRemoteShellSettings(remote);
            localUpdatedAtRef.current = remote.updatedAt;
            lastSyncedFingerprintRef.current = remoteFp;
            lastObservedLocalFpRef.current = remoteFp;
            initialRemoteHydratedRef.current = true;
            const syncedTs = Date.now();
            saveShellSyncMeta({
              localUpdatedAt: remote.updatedAt,
              lastSyncedAt: syncedTs,
            });
            setShellLastSyncedAt(syncedTs);
            setShellSyncErrorCode(null);
            setShellSyncStatus('synced');
            return;
          }

          // Local edits are strictly newer than remote -> push once to converge cloud
          initialRemoteHydratedRef.current = true;
          lastObservedLocalFpRef.current = localFp;
          void executePushToCloud(firebaseUser, localPayload);
          return;
        }

        // No remote shell settings stored yet -> seed Firestore once with current allowlist
        initialRemoteHydratedRef.current = true;
        const seedTs = localUpdatedAtRef.current > 0 ? localUpdatedAtRef.current : Date.now();
        const seedPayload = latestBuildPayloadRef.current(seedTs);
        lastObservedLocalFpRef.current = getShellSettingsFingerprint(seedPayload);
        void executePushToCloud(firebaseUser, seedPayload);
      },
      ({ offline, code }) => {
        if (cancelled) return;
        // Graceful fallback: local OS remains 100% functional
        setShellSyncErrorCode(code);
        setShellSyncStatus(offline ? 'offline' : 'error');
      }
    );

    return () => {
      cancelled = true;
      unsub();
    };
  }, [firebaseUser, shellSyncEnabled, applyRemoteShellSettings, executePushToCloud]);

  // Debounced push (1500ms) on allowlisted local changes with structural no-op guard
  useEffect(() => {
    if (applyingRemoteRef.current) return;

    const candidatePayload = buildCurrentSyncPayload(localUpdatedAtRef.current || Date.now());
    const currentFp = getShellSettingsFingerprint(candidatePayload);

    // First mount observation: record baseline fingerprint without marking dirty or writing
    if (lastObservedLocalFpRef.current === null) {
      lastObservedLocalFpRef.current = currentFp;
      return;
    }

    if (currentFp === lastObservedLocalFpRef.current) {
      return;
    }

    // Genuine local change detected
    const changeTs = Date.now();
    lastObservedLocalFpRef.current = currentFp;
    localUpdatedAtRef.current = changeTs;
    saveShellSyncMeta({ localUpdatedAt: changeTs });

    if (!firebaseUser || !shellSyncEnabled || !initialRemoteHydratedRef.current) {
      return;
    }
    if (currentFp === lastSyncedFingerprintRef.current) {
      return;
    }

    if (syncDebounceTimerRef.current !== null) {
      window.clearTimeout(syncDebounceTimerRef.current);
    }

    const payloadToPush: SyncedShellSettings = {
      ...candidatePayload,
      updatedAt: changeTs,
    };

    syncDebounceTimerRef.current = window.setTimeout(() => {
      syncDebounceTimerRef.current = null;
      if (!auth.currentUser || auth.currentUser.uid !== firebaseUser.uid) return;
      if (getShellSettingsFingerprint(payloadToPush) === lastSyncedFingerprintRef.current) return;
      void executePushToCloud(firebaseUser, payloadToPush);
    }, SHELL_SYNC_DEBOUNCE_MS);

    return () => {
      if (syncDebounceTimerRef.current !== null) {
        window.clearTimeout(syncDebounceTimerRef.current);
        syncDebounceTimerRef.current = null;
      }
    };
  }, [
    buildCurrentSyncPayload,
    externalSyncTick,
    firebaseUser,
    shellSyncEnabled,
    executePushToCloud,
  ]);

  const syncShellSettingsNow = useCallback(async (): Promise<boolean> => {
    if (!firebaseUser || !shellSyncEnabled) return false;
    if (syncDebounceTimerRef.current !== null) {
      window.clearTimeout(syncDebounceTimerRef.current);
      syncDebounceTimerRef.current = null;
    }
    const now = Date.now();
    const payload = latestBuildPayloadRef.current(now);
    lastObservedLocalFpRef.current = getShellSettingsFingerprint(payload);
    localUpdatedAtRef.current = now;
    saveShellSyncMeta({ localUpdatedAt: now });
    return executePushToCloud(firebaseUser, payload);
  }, [firebaseUser, shellSyncEnabled, executePushToCloud]);

  // Persist Windows State (including closed/minimized windows so progress is retained)
  useEffect(() => {
    try {
      localStorage.setItem(LS_WINDOWS_KEY, JSON.stringify(allWindows));
    } catch {
      // Ignore quota error
    }
  }, [allWindows]);

  // Persist Apps
  useEffect(() => {
    try {
      localStorage.setItem(LS_APPS_KEY, JSON.stringify(installedApps));
    } catch {
      // Ignore quota error
    }
  }, [installedApps]);

  // Persist Themes
  useEffect(() => {
    try {
      localStorage.setItem(LS_THEMES_KEY, JSON.stringify(installedThemeIds));
    } catch {
      // Ignore quota error
    }
  }, [installedThemeIds]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_CURRENT_THEME_KEY, JSON.stringify(currentThemeId));
    } catch {
      // Ignore quota error
    }
  }, [currentThemeId]);

  // Persist Calendar Tasks
  useEffect(() => {
    try {
      localStorage.setItem(LS_TASKS_KEY, JSON.stringify(calendarTasks));
    } catch {
      // Ignore quota error
    }
  }, [calendarTasks]);

  // Persist File System (exclude ephemeral blob: URLs and notify clearly on quota overflow)
  const lastQuotaWarnRef = useRef<number>(0);
  useEffect(() => {
    const sanitizeForStorage = (folder: VirtualFolder, compact = false): VirtualFolder => ({
      ...folder,
      children: folder.children.map((node) => {
        if (node.kind === 'folder') {
          return sanitizeForStorage(node, compact);
        }
        const rawContent = typeof node.content === 'string' ? node.content : '';
        const isEphemeralBlob = rawContent.startsWith('blob:');
        let safeContent = isEphemeralBlob ? (node.storageUrl || '') : rawContent;
        if (compact && safeContent.length > 131072 && (node.localAssetId || node.storageUrl)) {
          safeContent = node.storageUrl || '';
        }
        if (safeContent !== rawContent) {
          return { ...node, content: safeContent };
        }
        return node;
      }),
    });

    try {
      const sanitized = sanitizeForStorage(fileSystem, false);
      localStorage.setItem(LS_FS_KEY, JSON.stringify(sanitized));
    } catch {
      try {
        const compacted = sanitizeForStorage(fileSystem, true);
        localStorage.setItem(LS_FS_KEY, JSON.stringify(compacted));
      } catch {
        const now = Date.now();
        if (now - lastQuotaWarnRef.current > 12000) {
          lastQuotaWarnRef.current = now;
          const title =
            language === 'ja' ? '保存容量の上限に達しました' : 'Storage Quota Exceeded';
          const body =
            language === 'ja'
              ? 'ブラウザのローカル保存容量が不足しているため、最新のファイル変更を保存できませんでした。不要な大きいファイルを削除してください。'
              : 'Browser localStorage quota is full. Recent file changes could not be persisted; please delete large unused files.';
          triggerDynamicIsland(title, body, 'AlertTriangle', 6500);
          addNotification({
            title,
            message: body,
            app: 'Files',
            icon: 'AlertTriangle',
          });
        }
      }
    }
  }, [fileSystem, language, triggerDynamicIsland, addNotification]);

  // Stylish tactile audio feedback using soundService scaled by volume & soundEnabled
  const playSound = useCallback((type: 'open' | 'click' | 'lock' | 'notify') => {
    if (!soundEnabled || volume <= 0) return;
    try {
      if (type === 'click') soundService.playClick();
      else if (type === 'open') soundService.playOpen();
      else if (type === 'lock') soundService.playLock();
      else if (type === 'notify') soundService.playNotify();
    } catch {
      // AudioContext might be blocked until user gesture
    }
  }, [soundEnabled, volume]);

  // Persist Icon Positions, Virtual Desktops & Desk Notes
  useEffect(() => {
    try {
      localStorage.setItem(LS_ICON_POS_KEY, JSON.stringify(desktopIconPositions));
    } catch {
      // Ignore quota error
    }
  }, [desktopIconPositions]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_DESKTOPS_KEY, JSON.stringify(desktops));
    } catch {
      // Ignore quota error
    }
  }, [desktops]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_DESK_NOTES_KEY, JSON.stringify(deskNotes));
    } catch {
      // Ignore quota error
    }
  }, [deskNotes]);

  const setDesktopIconSize = useCallback(
    (newSize: DesktopIconSize) => {
      playSound('click');
      const oldPreset = DESKTOP_ICON_SIZE_PRESETS[desktopIconSize] ?? DESKTOP_ICON_SIZE_PRESETS.medium;
      const newPreset = DESKTOP_ICON_SIZE_PRESETS[newSize] ?? DESKTOP_ICON_SIZE_PRESETS.medium;
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
      const maxCols = Math.max(2, Math.floor((vw - 24) / newPreset.cellW));
      const maxRows = Math.max(3, Math.floor((vh - 76) / newPreset.cellH));

      setDesktopIconSizeState(newSize);
      setDesktopIconPositions((prev) => {
        const next: Record<string, { x: number; y: number }> = {};
        const occupied = new Set<string>();
        Object.entries(prev).forEach(([key, pos]) => {
          let col = Math.max(0, Math.min(maxCols - 1, Math.round((pos.x - 16) / oldPreset.cellW)));
          let row = Math.max(0, Math.min(maxRows - 1, Math.round((pos.y - 16) / oldPreset.cellH)));
          while (occupied.has(`${col},${row}`)) {
            row += 1;
            if (row >= maxRows) {
              row = 0;
              col += 1;
            }
          }
          occupied.add(`${col},${row}`);
          next[key] = {
            x: 16 + col * newPreset.cellW,
            y: 16 + row * newPreset.cellH,
          };
        });
        return next;
      });
    },
    [playSound, desktopIconSize]
  );

  const updateDesktopIconPosition = useCallback(
    (id: string, x: number, y: number) => {
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
      const preset = DESKTOP_ICON_SIZE_PRESETS[desktopIconSize] ?? DESKTOP_ICON_SIZE_PRESETS.medium;

      if (!gridSnapEnabled) {
        const clampedX = Math.max(8, Math.min(vw - preset.boxW - 8, Math.round(x)));
        const clampedY = Math.max(8, Math.min(vh - preset.boxH - 56, Math.round(y)));
        setDesktopIconPositions((prev) => ({
          ...prev,
          [id]: { x: clampedX, y: clampedY },
        }));
        return;
      }

      const maxCols = Math.max(2, Math.floor((vw - 24) / preset.cellW));
      const maxRows = Math.max(3, Math.floor((vh - 76) / preset.cellH));
      const targetCol = Math.max(0, Math.min(maxCols - 1, Math.round((x - 16) / preset.cellW)));
      const targetRow = Math.max(0, Math.min(maxRows - 1, Math.round((y - 16) / preset.cellH)));
      const snappedX = 16 + targetCol * preset.cellW;
      const snappedY = 16 + targetRow * preset.cellH;

      setDesktopIconPositions((prev) => {
        const prevPos = prev[id];
        const next = { ...prev };

        // Check if another icon already occupies this grid slot
        const collidingEntry = Object.entries(prev).find(([otherId, pos]) => {
          if (otherId === id) return false;
          const cCol = Math.round((pos.x - 16) / preset.cellW);
          const cRow = Math.round((pos.y - 16) / preset.cellH);
          return cCol === targetCol && cRow === targetRow;
        });

        next[id] = { x: snappedX, y: snappedY };

        if (collidingEntry) {
          const [otherId] = collidingEntry;
          if (prevPos) {
            // Swap with previous slot of dragged icon
            const prevCol = Math.max(0, Math.min(maxCols - 1, Math.round((prevPos.x - 16) / preset.cellW)));
            const prevRow = Math.max(0, Math.min(maxRows - 1, Math.round((prevPos.y - 16) / preset.cellH)));
            next[otherId] = {
              x: 16 + prevCol * preset.cellW,
              y: 16 + prevRow * preset.cellH,
            };
          } else {
            // Find first open slot
            const occupied = new Set(
              Object.entries(next)
                .filter(([k]) => k !== otherId)
                .map(([, p]) => `${Math.round((p.x - 16) / preset.cellW)},${Math.round((p.y - 16) / preset.cellH)}`)
            );
            let fCol = 0;
            let fRow = 0;
            while (occupied.has(`${fCol},${fRow}`)) {
              fRow += 1;
              if (fRow >= maxRows) {
                fRow = 0;
                fCol += 1;
              }
            }
            next[otherId] = {
              x: 16 + fCol * preset.cellW,
              y: 16 + fRow * preset.cellH,
            };
          }
        }
        return next;
      });
    },
    [desktopIconSize, gridSnapEnabled]
  );

  const resetDesktopIconPositions = useCallback(
    (snapToGrid?: boolean) => {
      playSound('click');
      const preset = DESKTOP_ICON_SIZE_PRESETS[desktopIconSize] ?? DESKTOP_ICON_SIZE_PRESETS.medium;
      if (snapToGrid) {
        setDesktopIconPositions((prev) => {
          const next: Record<string, { x: number; y: number }> = {};
          const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
          const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
          const maxCols = Math.max(2, Math.floor((vw - 24) / preset.cellW));
          const maxRows = Math.max(3, Math.floor((vh - 76) / preset.cellH));
          const occupied = new Set<string>();
          Object.entries(prev).forEach(([key, pos]) => {
            let col = Math.max(0, Math.min(maxCols - 1, Math.round((pos.x - 16) / preset.cellW)));
            let row = Math.max(0, Math.min(maxRows - 1, Math.round((pos.y - 16) / preset.cellH)));
            while (occupied.has(`${col},${row}`)) {
              row += 1;
              if (row >= maxRows) {
                row = 0;
                col += 1;
              }
            }
            occupied.add(`${col},${row}`);
            next[key] = {
              x: 16 + col * preset.cellW,
              y: 16 + row * preset.cellH,
            };
          });
          return next;
        });
      } else {
        setDesktopIconPositions(computeDefaultIconPositions(desktopIconSize));
      }
    },
    [playSound, desktopIconSize]
  );

  const toggleTaskView = useCallback(() => {
    playSound('click');
    setTaskViewOpen((v) => !v);
  }, [playSound]);

  const switchDesktop = useCallback((id: string) => {
    playSound('click');
    setActiveDesktopId(id);
    setTaskViewOpen(false);
  }, [playSound]);

  const createDesktop = useCallback(() => {
    playSound('open');
    const nextNum = desktopsRef.current.length + 1;
    const newDesk: VirtualDesktop = {
      id: `desk-${Date.now()}`,
      name: language === 'ja' ? `デスクトップ ${nextNum}` : `Desktop ${nextNum}`,
    };
    setDesktops((prev) => [...prev, newDesk]);
    setActiveDesktopId(newDesk.id);
  }, [playSound, language]);

  const removeDesktop = useCallback((id: string) => {
    playSound('click');
    const current = desktopsRef.current;
    if (current.length <= 1) return;
    const remaining = current.filter((d) => d.id !== id);
    if (remaining.length === current.length || remaining.length === 0) return;
    const fallbackId = remaining[0].id;
    setDesktops(remaining);
    setWindows((ws) =>
      ws.map((w) => (w.desktopId === id ? { ...w, desktopId: fallbackId } : w))
    );
    setActiveDesktopId((curr) => (curr === id ? fallbackId : curr));
  }, [playSound]);

  const moveWindowToDesktop = useCallback((winId: string, desktopId: string) => {
    playSound('click');
    setWindows((ws) =>
      ws.map((w) => (w.id === winId ? { ...w, desktopId, minimized: false } : w))
    );
  }, [playSound]);

  const addDeskNote = useCallback(() => {
    playSound('open');
    const colors: DeskStickyNote['color'][] = ['cyan', 'violet', 'amber', 'emerald', 'rose'];
    setDeskNotes((prev) => [
      ...prev,
      {
        id: `note-${Date.now()}`,
        text: language === 'ja' ? 'デスクメモをここに入力...' : 'Write a desk note...',
        color: colors[prev.length % colors.length],
        x: 240 + (prev.length % 5) * 32,
        y: 80 + (prev.length % 5) * 32,
      },
    ]);
  }, [playSound, language]);

  const updateDeskNote = useCallback((id: string, patch: Partial<DeskStickyNote>) => {
    setDeskNotes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)));
  }, []);

  const deleteDeskNote = useCallback((id: string) => {
    playSound('click');
    setDeskNotes((prev) => prev.filter((n) => n.id !== id));
  }, [playSound]);

  const focusWindow = useCallback((id: string) => {
    setWindows((ws) => {
      const { baseWindows, nextZ } = allocateWindowZ(ws, zCounter);
      return baseWindows.map((w) => {
        if (w.id !== id) return w;
        const safeRect = w.maximized ? {} : clampWindowRect(w);
        return { ...w, ...safeRect, zIndex: nextZ, minimized: false, closed: false };
      });
    });
  }, []);

  const openApp = useCallback(
    (rawAppId: AppId, opts?: OpenOptions) => {
      const appId: AppId = rawAppId === 'sysmon' ? 'taskmanager' : rawAppId;
      playSound('open');
      setTaskViewOpen(false);
      setWindows((ws) => {
        const { baseWindows, nextZ } = allocateWindowZ(ws, zCounter);
        // Reuse existing window (even if closed or minimized) so progress and current screen are preserved!
        const existing = baseWindows.find((w) => w.appId === appId);
        if (existing && (appId !== 'notepad' || !opts?.payload)) {
          return baseWindows.map((w) => {
            if (w.id !== existing.id) return w;
            const safeRect = w.maximized ? {} : clampWindowRect(w);
            return {
              ...w,
              ...safeRect,
              zIndex: nextZ,
              minimized: false,
              closed: false,
              desktopId: activeDesktopId,
              ...(opts?.payload !== undefined ? { payload: opts.payload } : {}),
              ...(opts?.title ? { title: opts.title } : {}),
            };
          });
        }
        const def = APP_DEFAULTS[appId] ?? {
          title: 'Application',
          icon: 'Sparkles',
          width: 760,
          height: 520,
        };
        idCounter.current += 1;
        const id = `win-${idCounter.current}`;
        const count = ws.filter((w) => !w.closed && (!w.desktopId || w.desktopId === activeDesktopId)).length;
        const wa = shellLayoutRef.current.snapWorkArea;
        const width = Math.max(Math.min(320, wa.width), Math.min(wa.width - 16, opts?.width ?? def.width));
        const height = Math.max(Math.min(220, wa.height), Math.min(wa.height - 16, opts?.height ?? def.height));
        const maxX = Math.max(wa.x, wa.x + wa.width - width);
        const maxY = Math.max(wa.y, wa.y + wa.height - height);
        const x = Math.max(wa.x, Math.min(maxX, wa.x + 28 + (count % 8) * 32));
        const y = Math.max(wa.y, Math.min(maxY, wa.y + 24 + (count % 8) * 26));
        const clamped = { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
        const win: WindowState = {
          id,
          appId,
          title: opts?.title ?? getLocalizedAppTitle(appId, language, def.title),
          icon: opts?.icon ?? def.icon,
          ...clamped,
          zIndex: nextZ,
          minimized: false,
          closed: false,
          maximized: false,
          desktopId: activeDesktopId,
          payload: opts?.payload,
        };
        return [...baseWindows, win];
      });
    },
    [activeDesktopId, playSound, language]
  );

  const launchInstalledApp = useCallback(
    (appId: string) => {
      playSound('open');
      setTaskViewOpen(false);
      const storeItem = STORE_CATALOG.find((s) => s.id === appId);
      if (storeItem?.builtInAppId) {
        openApp(storeItem.builtInAppId, { payload: { gameId: storeItem.id } });
        return;
      }
      const app = installedApps.find((a) => a.appId === appId || a.id === appId);
      if (!app) {
        // Fallback to built-in openApp so clicking any shortcut never silently fails
        openApp(appId as AppId);
        return;
      }
      if (app.builtInAppId) {
        openApp(app.builtInAppId, { payload: { gameId: app.id } });
        return;
      }
      setWindows((ws) => {
        const { baseWindows, nextZ } = allocateWindowZ(ws, zCounter);
        const existing = baseWindows.find((w) => w.appId === app.appId);
        if (existing) {
          return baseWindows.map((w) => {
            if (w.id !== existing.id) return w;
            const safeRect = w.maximized ? {} : clampWindowRect(w);
            return {
              ...w,
              ...safeRect,
              zIndex: nextZ,
              minimized: false,
              closed: false,
              desktopId: activeDesktopId,
            };
          });
        }
        idCounter.current += 1;
        const id = `win-${idCounter.current}`;
        const count = baseWindows.filter((w) => !w.closed && (!w.desktopId || w.desktopId === activeDesktopId)).length;
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
        const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
        const width = Math.min(vw - 20, 840);
        const height = Math.min(vh - 70, 560);
        const maxX = Math.max(16, vw - width - 24);
        const maxY = Math.max(16, vh - height - 64);
        const x = Math.max(16, Math.min(maxX, 76 + (count % 8) * 36));
        const y = Math.max(16, Math.min(maxY, 40 + (count % 8) * 30));
        const clamped = clampWindowRect({ x, y, width, height }, 840, 560);
        const win: WindowState = {
          id,
          appId: app.appId,
          title: app.name,
          icon: app.icon,
          ...clamped,
          zIndex: nextZ,
          minimized: false,
          closed: false,
          maximized: false,
          desktopId: activeDesktopId,
          payload: {
            appInfo: app,
            url: app.url,
            tsxSource: app.tsxSource,
            fileName: app.fileName,
            isCustomApp: Boolean(app.url || app.tsxSource),
          },
        };
        return [...baseWindows, win];
      });
    },
    [installedApps, activeDesktopId, openApp, playSound]
  );

  const closeWindow = useCallback((id: string) => {
    playSound('click');
    // Remove window from allWindows completely so state/progress is reset; only minimize preserves progress
    setWindows((ws) => ws.filter((w) => w.id !== id));
  }, [playSound]);

  const minimizeWindow = useCallback((id: string) => {
    playSound('click');
    // Keep window in allWindows with minimized: true so internal state & user progress are preserved
    setWindows((ws) => ws.map((w) => (w.id === id ? { ...w, minimized: true } : w)));
  }, [playSound]);

  const closeAllWindows = useCallback(() => {
    playSound('click');
    setWindows([]);
  }, [playSound]);

  const restoreWindow = useCallback(
    (id: string) => {
      setWindows((ws) => {
        const { baseWindows, nextZ } = allocateWindowZ(ws, zCounter);
        return baseWindows.map((w) => {
          if (w.id !== id) return w;
          const safeRect = w.maximized ? {} : clampWindowRect(w);
          return { ...w, ...safeRect, minimized: false, closed: false, zIndex: nextZ };
        });
      });
    },
    []
  );

  const toggleMaximize = useCallback((id: string) => {
    playSound('click');
    setWindows((ws) => {
      const { baseWindows, nextZ } = allocateWindowZ(ws, zCounter);
      const wa = shellLayoutRef.current.snapWorkArea;
      return baseWindows.map((w) => {
        if (w.id !== id) return w;
        if (w.maximized) {
          const fallbackRect = {
            x: wa.x + 64,
            y: wa.y + 42,
            width: Math.min(820, wa.width),
            height: Math.min(540, wa.height),
          };
          const target = w.prevRect ?? fallbackRect;
          // Ensure restored window never lands off-screen or trapped behind a moved dock/shellMode
          const clampedW = Math.max(Math.min(320, wa.width), Math.min(wa.width, Math.round(target.width)));
          const clampedH = Math.max(Math.min(220, wa.height), Math.min(wa.height, Math.round(target.height)));
          const maxX = Math.max(wa.x, wa.x + wa.width - clampedW);
          const maxY = Math.max(wa.y, wa.y + wa.height - 44);
          const safeRect = {
            x: Math.max(wa.x, Math.min(maxX, Math.round(target.x))),
            y: Math.max(wa.y, Math.min(maxY, Math.round(target.y))),
            width: clampedW,
            height: clampedH,
          };
          return { ...w, maximized: false, zIndex: nextZ, ...safeRect, prevRect: undefined };
        }
        return {
          ...w,
          maximized: true,
          zIndex: nextZ,
          prevRect: { x: w.x, y: w.y, width: w.width, height: w.height },
        };
      });
    });
  }, [playSound]);

  const updateWindowRect = useCallback(
    (id: string, rect: Partial<Pick<WindowState, 'x' | 'y' | 'width' | 'height'>>) => {
      setWindows((ws) =>
        ws.map((w) => {
          if (w.id !== id) return w;
          const merged = {
            x: rect.x ?? w.x,
            y: rect.y ?? w.y,
            width: rect.width ?? w.width,
            height: rect.height ?? w.height,
          };
          const clamped = clampWindowRect(merged, w.width, w.height, { allowPartialOffscreenX: true });
          return { ...w, ...clamped };
        })
      );
    },
    []
  );

  const getTopWindowId = useCallback(() => {
    let topId: string | null = null;
    let topZ = -1;
    for (const w of windows) {
      if (!w.minimized && w.zIndex > topZ) {
        topZ = w.zIndex;
        topId = w.id;
      }
    }
    return topId;
  }, [windows]);

  const saveFile = useCallback((path: string[], name: string, content: string) => {
    setFileSystem((fs) => {
      const clone: VirtualFolder = JSON.parse(JSON.stringify(fs));
      let folder = clone;
      for (const seg of path) {
        const next = folder.children.find((c) => c.name === seg && c.kind === 'folder');
        if (!next || next.kind !== 'folder') return fs;
        folder = next;
      }
      const existing = folder.children.find((c) => c.name === name && c.kind === 'file');
      if (existing && existing.kind === 'file') {
        existing.content = content;
      } else {
        folder.children.push({
          id: `file-${Date.now()}`,
          name,
          kind: 'file',
          type: 'text',
          content,
          createdAt: Date.now(),
        });
      }
      return clone;
    });
  }, []);

  const createFolder = useCallback((path: string[], folderName: string) => {
    setFileSystem((fs) => {
      const clone: VirtualFolder = JSON.parse(JSON.stringify(fs));
      let folder = clone;
      for (const seg of path) {
        const next = folder.children.find((c) => c.name === seg && c.kind === 'folder');
        if (!next || next.kind !== 'folder') return fs;
        folder = next;
      }
      if (!folder.children.some((c) => c.name === folderName)) {
        folder.children.push({
          id: `folder-${Date.now()}`,
          name: folderName,
          kind: 'folder',
          children: [],
        });
      }
      return clone;
    });
  }, []);

  const deleteNode = useCallback((path: string[], nodeName: string) => {
    setFileSystem((fs) => {
      const clone: VirtualFolder = JSON.parse(JSON.stringify(fs));
      let folder = clone;
      for (const seg of path) {
        const next = folder.children.find((c) => c.name === seg && c.kind === 'folder');
        if (!next || next.kind !== 'folder') return fs;
        folder = next;
      }
      folder.children = folder.children.filter((c) => c.name !== nodeName);
      return clone;
    });
  }, []);

  const recycleFile = useCallback((path: string[], nodeName: string) => {
    setFileSystem((fs) => {
      const clone: VirtualFolder = JSON.parse(JSON.stringify(fs));
      let folder = clone;
      for (const seg of path) {
        const next = folder.children.find((c) => c.name === seg && c.kind === 'folder');
        if (!next || next.kind !== 'folder') return fs;
        folder = next;
      }
      const targetIdx = folder.children.findIndex((c) => c.name === nodeName);
      if (targetIdx === -1) return fs;
      const [item] = folder.children.splice(targetIdx, 1);

      // Find or create recycle bin folder in root
      let trashFolder = clone.children.find((c) => c.id === 'trash' || c.name.toLowerCase().includes('recycle') || c.name.toLowerCase().includes('trash'));
      if (!trashFolder || trashFolder.kind !== 'folder') {
        trashFolder = { id: 'trash', name: 'Recycle Bin', kind: 'folder', children: [] };
        clone.children.push(trashFolder);
      }
      (trashFolder as VirtualFolder).children.push(item);
      return clone;
    });
    playSound('notify');
  }, [playSound]);

  const emptyRecycleBin = useCallback(() => {
    setFileSystem((fs) => {
      const clone: VirtualFolder = JSON.parse(JSON.stringify(fs));
      const trashFolder = clone.children.find((c) => c.id === 'trash' || c.name.toLowerCase().includes('recycle') || c.name.toLowerCase().includes('trash'));
      if (trashFolder && trashFolder.kind === 'folder') {
        trashFolder.children = [];
      }
      return clone;
    });
    playSound('click');
  }, [playSound]);

  const restoreRecycleFile = useCallback((nodeName: string) => {
    setFileSystem((fs) => {
      const clone: VirtualFolder = JSON.parse(JSON.stringify(fs));
      const trashFolder = clone.children.find((c) => c.id === 'trash' || c.name.toLowerCase().includes('recycle') || c.name.toLowerCase().includes('trash'));
      if (!trashFolder || trashFolder.kind !== 'folder') return fs;
      const targetIdx = trashFolder.children.findIndex((c) => c.name === nodeName);
      if (targetIdx === -1) return fs;
      const [item] = trashFolder.children.splice(targetIdx, 1);

      // Restore into Documents or root
      const docsFolder = clone.children.find((c) => c.id === 'documents' || c.name === 'Documents');
      if (docsFolder && docsFolder.kind === 'folder') {
        docsFolder.children.push(item);
      } else {
        clone.children.push(item);
      }
      return clone;
    });
    playSound('open');
  }, [playSound]);

  const openFileNode = useCallback(
    (node: VirtualNode) => {
      if (node.kind === 'folder') {
        openApp('explorer', { payload: { folderPath: [node.name] } });
        return;
      }

      const launchWithContent = (resolvedContent: string) => {
        if (node.type === 'text') {
          openApp('notepad', {
            title: node.name,
            payload: { fileName: node.name, content: resolvedContent },
            width: 640,
            height: 500,
          });
        } else {
          openApp('browser', {
            title: node.name,
            payload: { url: resolvedContent, isImage: true },
          });
        }
      };

      if (node.content && node.content.trim().length > 0) {
        launchWithContent(node.content);
        return;
      }

      void (async () => {
        const result = await hydrateFileNodeContent(node);
        if (result.content !== null) {
          launchWithContent(result.content);
          return;
        }
        const isJa = language === 'ja';
        addNotification({
          title: isJa ? 'この端末に実体がありません' : 'File Body Missing Locally',
          message: isJa
            ? `「${node.name}」の本体データがこの端末のストレージまたはクラウドに存在しないため開けません。`
            : `"${node.name}" has no stored content on this device or remote storage.`,
          time: isJa ? 'たった今' : 'Just now',
          app: isJa ? 'ファイル' : 'Files',
          icon: 'AlertTriangle',
        });
      })();
    },
    [openApp, addNotification, language]
  );

  const quickSettingsRef = useRef(quickSettings);
  quickSettingsRef.current = quickSettings;

  const toggleQuick = useCallback((key: 'wifi' | 'bluetooth' | 'darkMode' | 'dnd' | 'liteMode' | 'batterySaver') => {
    const nextVal = !quickSettingsRef.current[key];
    if (key === 'liteMode') {
      setLiteMode(nextVal);
      return;
    }
    setQuickSettings((q) => ({ ...q, [key]: nextVal }));
    if (key === 'darkMode') {
      setTheme(nextVal ? 'dark' : 'light');
    }
  }, [setTheme, setLiteMode]);

  const addCustomWallpaper = useCallback((name: string, dataUrl: string) => {
    const id = `custom-${Date.now()}`;
    const idbKey = getWallpaperIdbKey(id);
    setCustomWallpapers((list) => [...list, { id, name, dataUrl }]);
    setSelectedCustomId(id);
    if (dataUrl.startsWith('data:')) {
      void (async () => {
        try {
          await saveLocalTextAsset(idbKey, name, dataUrl, 'text/plain;charset=utf-8');
          const verified = await loadLocalTextAsset(idbKey);
          if (verified === dataUrl) {
            setCustomWallpapers((list) =>
              list.map((wp) => (wp.id === id ? { ...wp, idbAssetId: idbKey } : wp))
            );
          }
        } catch {
          // Keep inline dataUrl intact on IDB failure (storageGuard already notified user)
        }
      })();
    }
  }, []);

  const toggleStart = useCallback(() => setStartOpen((v) => !v), []);

  const installApp = useCallback((app: Partial<StoreApp> & { name: string; icon: string; description: string; author: string; category: 'utilities' | 'games' | 'office' | 'audio' }) => {
    playSound('notify');
    setInstalledApps((list) => {
      const id = app.id || `custom-${Date.now()}`;
      if (list.some((a) => a.id === id)) return list;
      const appId = app.builtInAppId ?? (app.tsxSource ? `tsx:${id}` : app.url ? `custom:${id}` : id);
      return [
        ...list,
        {
          id,
          appId,
          name: app.name,
          icon: app.icon,
          description: app.description,
          author: app.author,
          category: app.category,
          installedAt: Date.now(),
          builtInAppId: app.builtInAppId,
          url: app.url,
          tsxSource: app.tsxSource,
          fileName: app.fileName,
          isCustom: Boolean(app.url || app.tsxSource),
        },
      ];
    });
  }, [playSound]);

  const uninstallApp = useCallback((appId: string) => {
    playSound('click');
    setInstalledApps((list) => list.filter((a) => a.id !== appId && a.appId !== appId));
  }, [playSound]);

  const isInstalled = useCallback(
    (appId: string) => installedApps.some((a) => a.id === appId || a.appId === appId),
    [installedApps]
  );

  // Theme Operations
  const isThemeInstalled = useCallback(
    (themeId: string) => installedThemeIds.includes(themeId),
    [installedThemeIds]
  );

  const installTheme = useCallback((themeId: string) => {
    playSound('notify');
    setInstalledThemeIds((prev) => (prev.includes(themeId) ? prev : [...prev, themeId]));
    const target = STORE_THEMES.find((t) => t.id === themeId);
    if (target) {
      addNotification({
        title: 'Theme Downloaded',
        message: `${target.name} has been added to your theme library.`,
        icon: 'Palette',
      });
      triggerDynamicIsland(target.name, 'Theme Downloaded', 'Palette');
    }
  }, [playSound, addNotification, triggerDynamicIsland]);

  const uninstallTheme = useCallback((themeId: string) => {
    playSound('click');
    setInstalledThemeIds((prev) => prev.filter((id) => id !== themeId));
    if (currentThemeId === themeId) {
      setCurrentThemeId(null);
    }
  }, [playSound, currentThemeId]);

  const applyThemeConfig = useCallback((themeId: string) => {
    const target = STORE_THEMES.find((t) => t.id === themeId);
    if (!target) return;
    playSound('open');
    setShellMode(target.config.shellMode);
    setDesignEngine(target.config.designEngine);
    setWallpaper(target.config.wallpaper);
    setTheme(target.config.theme);
    if (target.config.blurAmount !== undefined) setBlurAmount(target.config.blurAmount);
    if (target.config.cornerRadius !== undefined) setCornerRadius(target.config.cornerRadius);
    if (target.config.transparency !== undefined) setTransparency(target.config.transparency);
    setCurrentThemeId(themeId);

    setInstalledThemeIds((prev) => (prev.includes(themeId) ? prev : [...prev, themeId]));

    addNotification({
      title: 'Theme Applied',
      message: `Active theme changed to ${target.name}.`,
      icon: 'Palette',
    });
    triggerDynamicIsland(target.name, 'Theme Activated', 'Check');
  }, [playSound, addNotification, triggerDynamicIsland]);

  // Calendar Task Operations
  const addTask = useCallback((task: Omit<CalendarTask, 'id'>) => {
    const id = `task-${Date.now()}`;
    setCalendarTasks((prev) => [
      { id, ...task },
      ...prev,
    ]);
  }, []);

  const toggleTask = useCallback((id: string) => {
    setCalendarTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t))
    );
  }, []);

  const deleteTask = useCallback((id: string) => {
    setCalendarTasks((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const lockSystem = useCallback(() => {
    if (setupWizardActive) return;
    playSound('lock');
    setLocked(true);
  }, [playSound, setupWizardActive]);

  const unlockSystem = useCallback(() => {
    playSound('open');
    setLocked(false);
  }, [playSound]);

  const setUser = useCallback((u: UserProfile | null) => {
    const clean = sanitizeLocalUserProfile(
      u as (UserProfile & { pin?: string; password?: string }) | null
    );
    setUserState(clean);
    if (clean) {
      setWelcome(true);
    }
  }, []);

  // Notify user when Option C Wake Lock continuous hold cap automatically releases Wake Lock
  const prevWakeLockCapReachedRef = useRef<boolean>(false);
  useEffect(() => {
    if (wakeLockState.capReached && !prevWakeLockCapReachedRef.current) {
      addNotification({
        title: language === 'ja' ? '画面スリープ防止を自動解除しました' : 'Screen Wake Lock Auto-Released',
        message:
          language === 'ja'
            ? `バッテリー保護のため、連続保持の上限（${wakeLockState.policy.maxHoldMinutes}分）に達して Wake Lock を解除しました。設定から延長または上限変更できます。`
            : `Wake Lock was released after reaching the ${wakeLockState.policy.maxHoldMinutes}-minute battery safeguard limit. Extend or adjust the cap in Settings.`,
      });
    }
    prevWakeLockCapReachedRef.current = wakeLockState.capReached;
  }, [wakeLockState.capReached, wakeLockState.policy.maxHoldMinutes, addNotification, language]);

  // System auto-lock / sleep after autoLockMinutes of idle (0 = Off, paused during initial setup or active Wake Lock)
  useEffect(() => {
    if (!autoLockMinutes || autoLockMinutes <= 0 || locked || setupWizardActive || wakeLockState.active) return;
    let timer: number;
    const timeoutMs = autoLockMinutes * 60 * 1000;
    const resetIdle = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!locked && !setupWizardActive) {
          lockSystem();
        }
      }, timeoutMs);
    };

    window.addEventListener('mousemove', resetIdle, { passive: true });
    window.addEventListener('pointerdown', resetIdle, { passive: true });
    window.addEventListener('keydown', resetIdle, { passive: true });
    window.addEventListener('wheel', resetIdle, { passive: true });
    window.addEventListener('touchstart', resetIdle, { passive: true });
    resetIdle();

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('mousemove', resetIdle);
      window.removeEventListener('pointerdown', resetIdle);
      window.removeEventListener('keydown', resetIdle);
      window.removeEventListener('wheel', resetIdle);
      window.removeEventListener('touchstart', resetIdle);
    };
  }, [locked, autoLockMinutes, setupWizardActive, wakeLockState.active, lockSystem]);

  // Global Keyboard Shortcuts (e.g. Win+L to lock system)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Check for Super/Alt/Meta + L
      if ((e.metaKey || e.altKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        lockSystem();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lockSystem]);

  const snapAllWindows5050 = useCallback(() => {
    const wa = shellLayoutRef.current.snapWorkArea;
    const gap = 12;
    const usableW = Math.max(320, wa.width - gap * 2);
    const usableH = Math.max(220, wa.height - gap * 2);
    setWindows((ws) => {
      const visible = ws.filter((w) => !w.minimized && !w.closed);
      if (visible.length === 0) return ws;
      if (visible.length === 1) {
        return ws.map((w) =>
          w.id === visible[0].id
            ? { ...w, maximized: false, x: wa.x + gap, y: wa.y + gap, width: usableW, height: usableH }
            : w
        );
      }
      const halfW = Math.floor((usableW - gap) / 2);
      return ws.map((w) => {
        const idx = visible.findIndex((v) => v.id === w.id);
        if (idx === 0) {
          return { ...w, maximized: false, x: wa.x + gap, y: wa.y + gap, width: halfW, height: usableH };
        }
        if (idx === 1) {
          return { ...w, maximized: false, x: wa.x + gap * 2 + halfW, y: wa.y + gap, width: halfW, height: usableH };
        }
        return w;
      });
    });
  }, []);

  const value: OSContextValue = {
    windows,
    mountedWindows,
    openApp,
    closeWindow,
    focusWindow,
    minimizeWindow,
    toggleMaximize,
    updateWindowRect,
    restoreWindow,
    getTopWindowId,
    fileSystem,
    setFileSystem,
    saveFile,
    createFolder,
    deleteNode,
    openFileNode,
    recycleFile,
    emptyRecycleBin,
    restoreRecycleFile,
    wallpaper,
    setWallpaper,
    customWallpapers,
    addCustomWallpaper,
    selectedCustomId,
    setSelectedCustomId,
    theme,
    setTheme,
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
    taskbarStyle,
    setTaskbarStyle,
    designEngine,
    setDesignEngine,
    nebulaPreset,
    setNebulaPreset,
    sleepClockStyle,
    setSleepClockStyle,
    sleepBackground,
    setSleepBackground,
    clockPosition,
    setClockPosition,
    temperature,
    blurAmount,
    setBlurAmount,
    cornerRadius,
    setCornerRadius,
    transparency,
    setTransparency,
    animSpeed,
    setAnimSpeed,
    glassCurvature,
    setGlassCurvature,
    glassSpecular,
    setGlassSpecular,
    glassWobble,
    setGlassWobble,
    glassDispersion,
    setGlassDispersion,
    glassNoise,
    setGlassNoise,
    auroraColor,
    setAuroraColor,
    auroraSpeed,
    setAuroraSpeed,
    auroraIntensity,
    setAuroraIntensity,
    auroraParticles,
    setAuroraParticles,
    quickSettings,
    toggleQuick,
    androidQuickSettings,
    toggleAndroidQuick,
    volume,
    setVolume,
    brightness,
    setBrightness,
    dynamicIslandEvent,
    triggerDynamicIsland,
    otaStatus,
    refreshOtaStatus,
    liteMode,
    setLiteMode,
    devicePerformance,
    refreshDevicePerformance,
    taskbarAlign,
    setTaskbarAlign,
    shellLayout,
    setDockEdge,
    setDockHideMode,
    setDockFloating,
    setShellBarHidden,
    setTopSystemBarHidden,
    reportShellBarThickness,
    reportTopBarHeight,
    autoHideTaskbar,
    setAutoHideTaskbar,
    shellSyncStatus,
    shellSyncEnabled,
    setShellSyncEnabled,
    shellLastSyncedAt,
    shellSyncAccountEmail: firebaseUser?.email ?? null,
    shellSyncErrorCode,
    syncShellSettingsNow,
    startOpen,
    setStartOpen,
    toggleStart,
    startMenuAnchor,
    setStartMenuAnchor,
    installedApps,
    installApp,
    uninstallApp,
    launchInstalledApp,
    isInstalled,
    storeCatalog: STORE_CATALOG,
    storeThemes: STORE_THEMES,
    installedThemeIds,
    currentThemeId,
    installTheme,
    uninstallTheme,
    applyThemeConfig,
    isThemeInstalled,
    calendarTasks,
    addTask,
    toggleTask,
    deleteTask,
    locked,
    lockSystem,
    unlockSystem,
    autoLockMinutes,
    setAutoLockMinutes,
    wakeLockState,
    acquireWakeLock,
    releaseWakeLock,
    setWakeLockManualHold,
    updateWakeLockPolicy,
    retryWakeLock,
    user,
    setUser,
    showWelcome,
    setWelcome,
    setupWizardActive,
    setSetupWizardActive,
    notifications,
    addNotification,
    clearNotifications,
    dismissNotification,
    widgetsOpen,
    toggleWidgets,
    copilotOpen,
    toggleCopilot,
    controlCenterOpen,
    toggleControlCenter,
    launchpadOpen,
    toggleLaunchpad,
    lockScreenStyle,
    setLockScreenStyle,
    touchMode,
    setTouchMode,
    soundEnabled,
    setSoundEnabled,
    snapAllWindows5050,
    playSound,
    desktops,
    activeDesktopId,
    taskViewOpen,
    setTaskViewOpen,
    toggleTaskView,
    switchDesktop,
    createDesktop,
    removeDesktop,
    moveWindowToDesktop,
    desktopIconPositions,
    updateDesktopIconPosition,
    resetDesktopIconPositions,
    desktopIconSize,
    setDesktopIconSize,
    gridSnapEnabled,
    setGridSnapEnabled,
    deskNotes,
    addDeskNote,
    updateDeskNote,
    deleteDeskNote,
    closeAllWindows,
    isMobileClient,
    isRealMobileDevice,
    isMobileUI,
    mobilePreviewEnabled,
    setMobilePreviewEnabled,
    mobileOsMode,
    setMobileOsMode,
    mobileOobeOpen,
    setMobileOobeOpen,
  };

  return <OSContext.Provider value={value}>{children}</OSContext.Provider>;
}

export function useOS() {
  const ctx = useContext(OSContext);
  if (!ctx) throw new Error('useOS must be used within OSProvider');
  return ctx;
}
