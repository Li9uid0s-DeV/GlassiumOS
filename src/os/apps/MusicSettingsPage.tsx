import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Cloud,
  FolderOpen,
  GripVertical,
  HelpCircle,
  Loader2,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CORE_MUSIC_THEMES,
  THEME_GALLERY_ITEMS,
  COMMUNITY_MUSIC_THEMES,
  MUSIC_FONT_PRESETS,
  DEFAULT_SHORTCUTS,
  type MusicPreferences,
  type MusicSettingsTabId,
  type MusicThemePalette,
  type SidebarNavItemId,
  type ShortcutBindings,
} from '../musicPreferencesStore';
import {
  VISUALIZER_PRESETS,
  type VisualizerPresetId,
} from './MusicAudioVisualizerCanvas';
import {
  BUILTIN_EQ_PRESETS,
  EQ_BAND_LABELS,
  globalAudio,
  type GlobalAudioState,
} from '../globalAudioManager';
import { SPEAKER_HARDWARE_PRESETS } from './MusicEqualizerPanel';
import { backendFetch } from '../backendConfig';
import {
  NATIVE_PROVIDER_META,
  type LyricsEngineSettings,
  type LyricsSyncEngineMode,
  type NativeLyricsProviderId,
} from './multiSourceLyricsService';
import { LyricsSyncModeSwitcher } from './MusicLyricsSourceFooter';
import { TidalProxyManagerSection } from './MusicConnectQualityPopovers';
import { MUSIC_APP_VERSION } from './MusicSidebar';
import type { MusicSettingsConfig } from '../proxyService';
import type { MusicTasteProfile } from '../musicTasteEngine';

export interface MusicSettingsPageProps {
  isDark: boolean;
  isJa: boolean;
  liteMode: boolean;
  themePalette: MusicThemePalette;
  prefs: MusicPreferences;
  onUpdatePrefs: (patch: Partial<MusicPreferences>) => void;
  musicSettings: MusicSettingsConfig;
  onUpdateMusicSettings: (patch: Partial<MusicSettingsConfig>) => void;
  onReplaceMusicSettings: (next: MusicSettingsConfig) => void;
  lyricsEngineSettings: LyricsEngineSettings;
  onUpdateLyricsEngineSettings: (
    patch: Partial<LyricsEngineSettings>,
    refetch?: boolean
  ) => void;
  onChangeSyncEngineMode: (mode: LyricsSyncEngineMode) => void;
  currentTrackGenre?: string;
  userName: string;
  userEmail?: string;
  isCloudSignedIn: boolean;
  tasteProfile: MusicTasteProfile;
  onResetTasteProfile: () => void;
  onExportLibraryJson: () => void;
  onImportLibraryJson: (file: File, mode: 'merge' | 'replace') => void;
  onExportSettingsJson: () => void;
  onImportSettingsJson: (file: File) => void;
  onClearCache: () => void;
  onResetLocalData: () => void;
  onOpenLocalMediaTab: () => void;
  onOpenAbout: () => void;
  onStatusToast: (msg: string) => void;
  initialTab?: MusicSettingsTabId;
}

const SETTINGS_TABS: {
  id: MusicSettingsTabId;
  labelJa: string;
  labelEn: string;
}[] = [
  { id: 'appearance', labelJa: '外観', labelEn: 'Appearance' },
  { id: 'interface', labelJa: 'インターフェース', labelEn: 'Interface' },
  { id: 'audio', labelJa: 'オーディオ', labelEn: 'Audio' },
  { id: 'scrobble', labelJa: 'Scrobble', labelEn: 'Scrobble' },
  { id: 'downloads', labelJa: 'ダウンロード', labelEn: 'Downloads' },
  { id: 'system', labelJa: 'システム', labelEn: 'System' },
];

const HEADPHONE_AUTOEQ_CATALOG: {
  id: string;
  name: string;
  type: 'over-ear' | 'in-ear' | 'speaker';
  typeLabelJa: string;
  typeLabelEn: string;
  bands: number[];
  preampDb: number;
}[] = [
  {
    id: 'sony-wh-1000xm5',
    name: 'Sony WH-1000XM5 (Rtings)',
    type: 'over-ear',
    typeLabelJa: 'オーバーイヤー',
    typeLabelEn: 'Over-ear',
    bands: [1.5, 0.5, -2.5, -3.0, 0.5, 2.0, 3.8, 4.5, 3.2, 2.8],
    preampDb: -1.8,
  },
  {
    id: 'apple-airpods-pro-2',
    name: 'Apple AirPods Pro2 (Rtings)',
    type: 'in-ear',
    typeLabelJa: 'インイヤー',
    typeLabelEn: 'In-ear',
    bands: [4.8, 3.8, 1.5, -0.5, 0.0, 1.2, 2.5, 3.2, 3.8, 4.2],
    preampDb: -2.0,
  },
  {
    id: 'sony-wf-1000xm5',
    name: 'Sony WF-1000XM5 (Rtings)',
    type: 'in-ear',
    typeLabelJa: 'インイヤー',
    typeLabelEn: 'In-ear',
    bands: [2.2, 1.0, -1.8, -1.2, 0.6, 2.4, 3.2, 2.8, 3.6, 3.2],
    preampDb: -1.8,
  },
  {
    id: 'samsung-buds3-pro',
    name: 'Samsung Galaxy Buds3 Pro (Rtings)',
    type: 'in-ear',
    typeLabelJa: 'インイヤー',
    typeLabelEn: 'In-ear',
    bands: [1.8, 0.8, -1.2, -0.6, 0.4, 1.6, 2.8, 2.2, 2.5, 2.0],
    preampDb: -1.5,
  },
  {
    id: 'sennheiser-hd-600',
    name: 'Sennheiser HD 600 (Rtings)',
    type: 'over-ear',
    typeLabelJa: 'オーバーイヤー',
    typeLabelEn: 'Over-ear',
    bands: [5.2, 3.4, 0.8, -0.8, -0.2, 0.4, -0.8, -0.4, 0.8, 1.6],
    preampDb: -2.5,
  },
  {
    id: 'bose-qc-ultra',
    name: 'Bose QuietComfort Ultra (Rtings)',
    type: 'over-ear',
    typeLabelJa: 'オーバーイヤー',
    typeLabelEn: 'Over-ear',
    bands: [2.0, 0.4, -2.0, -1.4, 0.8, 1.8, 2.6, 3.0, 2.4, 2.0],
    preampDb: -1.6,
  },
  {
    id: 'audio-technica-m50x',
    name: 'Audio-Technica ATH-M50x (Rtings)',
    type: 'over-ear',
    typeLabelJa: 'オーバーイヤー',
    typeLabelEn: 'Over-ear',
    bands: [1.2, -0.6, -2.2, -1.8, 1.4, 2.2, 1.0, -1.6, 0.8, 1.8],
    preampDb: -1.5,
  },
  ...SPEAKER_HARDWARE_PRESETS.filter(
    (s) => !s.label.toLowerCase().includes('sony wh-1000xm5') && !s.label.toLowerCase().includes('airpods pro 2')
  ).map((s) => ({
    id: `spk-${s.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name: s.label,
    type: (s.brandGroup === 'jbl-quantum' ? 'over-ear' : 'speaker') as
      | 'over-ear'
      | 'in-ear'
      | 'speaker',
    typeLabelJa: s.brandGroup === 'jbl-quantum' ? 'ヘッドセット' : 'スピーカー',
    typeLabelEn: s.brandGroup === 'jbl-quantum' ? 'Headset' : 'Speaker',
    bands: s.bands,
    preampDb: s.preampDb,
  })),
];

const SIDEBAR_ITEM_META: Record<
  SidebarNavItemId,
  { labelJa: string; labelEn: string }
> = {
  home: { labelJa: 'ホーム', labelEn: 'Home' },
  library: { labelJa: 'ライブラリ', labelEn: 'Library' },
  recent: { labelJa: '最近再生', labelEn: 'Recently Played' },
  'import-export': { labelJa: 'インポート / 出力', labelEn: 'Import / Export' },
  settings: { labelJa: '設定', labelEn: 'Settings' },
};

const SHORTCUT_LABELS: {
  key: keyof ShortcutBindings;
  labelJa: string;
  labelEn: string;
}[] = [
  { key: 'playPause', labelJa: '再生 / 一時停止', labelEn: 'Play / Pause' },
  { key: 'nextTrack', labelJa: '次の曲', labelEn: 'Next Track' },
  { key: 'prevTrack', labelJa: '前の曲', labelEn: 'Previous Track' },
  { key: 'searchFocus', labelJa: '検索にフォーカス', labelEn: 'Focus Search' },
  { key: 'toggleMute', labelJa: 'ミュート切替', labelEn: 'Toggle Mute' },
  { key: 'toggleLyrics', labelJa: '歌詞表示切替', labelEn: 'Toggle Lyrics' },
  { key: 'openSettings', labelJa: '設定を開く', labelEn: 'Open Settings' },
];

const ToggleSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
  isDark: boolean;
  disabled?: boolean;
}> = ({ checked, onChange, ariaLabel, isDark, disabled }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    disabled={disabled}
    onClick={() => !disabled && onChange(!checked)}
    style={checked ? { backgroundColor: 'var(--music-accent, #fa243c)' } : undefined}
    className={`music-alive-btn relative inline-flex h-6 w-11 shrink-0 items-center rounded-full cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
      checked
        ? 'shadow-sm'
        : isDark
        ? 'bg-white/[0.16]'
        : 'bg-slate-900/[0.18]'
    }`}
  >
    <span
      style={checked ? { backgroundColor: 'var(--music-accent-fg, #ffffff)' } : undefined}
      className={`inline-block h-4 w-4 rounded-full shadow-sm transition-transform duration-200 ${
        checked
          ? 'translate-x-6'
          : isDark
          ? 'translate-x-1 bg-zinc-300'
          : 'translate-x-1 bg-white'
      }`}
    />
  </button>
);

const SettingsSection: React.FC<{
  title: string;
  subtitle?: string;
  cardStyle: React.CSSProperties;
  isDark: boolean;
  children: React.ReactNode;
}> = ({ title, subtitle, cardStyle, isDark, children }) => (
  <section className="space-y-2.5">
    <div className="px-1">
      <h3
        className={`text-[13px] font-medium tracking-wide ${
          isDark ? 'text-white/62' : 'text-slate-600'
        }`}
      >
        {title}
      </h3>
      {subtitle && (
        <p className={`text-[11px] mt-0.5 ${isDark ? 'text-white/42' : 'text-slate-500'}`}>
          {subtitle}
        </p>
      )}
    </div>
    <div
      style={cardStyle}
      className={`rounded-2xl border overflow-hidden divide-y ${
        isDark ? 'divide-white/[0.08]' : 'divide-slate-900/[0.08]'
      }`}
    >
      {children}
    </div>
  </section>
);

const SettingsRow: React.FC<{
  label: string;
  description?: string;
  isDark: boolean;
  right: React.ReactNode;
  alignTop?: boolean;
}> = ({ label, description, isDark, right, alignTop = false }) => (
  <div
    className={`px-4 sm:px-5 py-3.5 flex ${
      alignTop ? 'items-start' : 'items-center'
    } justify-between gap-4`}
  >
    <div className="min-w-0 flex-1">
      <div className="text-[14px] font-medium leading-snug">{label}</div>
      {description && (
        <p
          className={`text-[12px] leading-relaxed mt-0.5 ${
            isDark ? 'text-white/50' : 'text-slate-500'
          }`}
        >
          {description}
        </p>
      )}
    </div>
    <div className="shrink-0 flex items-center gap-2">{right}</div>
  </div>
);

export const MusicSettingsPage: React.FC<MusicSettingsPageProps> = ({
  isDark,
  isJa,
  liteMode,
  themePalette,
  prefs,
  onUpdatePrefs,
  musicSettings,
  onUpdateMusicSettings,
  onReplaceMusicSettings,
  lyricsEngineSettings,
  onUpdateLyricsEngineSettings,
  onChangeSyncEngineMode,
  currentTrackGenre = 'J-Pop',
  userName,
  userEmail,
  isCloudSignedIn,
  tasteProfile,
  onResetTasteProfile,
  onExportLibraryJson,
  onImportLibraryJson,
  onExportSettingsJson,
  onImportSettingsJson,
  onClearCache,
  onResetLocalData,
  onOpenLocalMediaTab,
  onOpenAbout,
  onStatusToast,
  initialTab = 'appearance',
}) => {
  const [activeTab, setActiveTab] = useState<MusicSettingsTabId>(initialTab);
  const [tabDirection, setTabDirection] = useState<1 | -1>(1);
  const [audioState, setAudioState] = useState<GlobalAudioState>(() =>
    globalAudio.getState()
  );

  // Community themes UI state
  const [themeSearch, setThemeSearch] = useState('');
  const [themeSort, setThemeSort] = useState<'popular' | 'name'>('popular');
  const [visibleCommunityCount, setVisibleCommunityCount] = useState(4);

  // EQ Studio / AIEQ state
  const [eqHelpOpen, setEqHelpOpen] = useState(false);
  const [aieqQuery, setAieqQuery] = useState('');
  const [aieqTypeFilter, setAieqTypeFilter] = useState<'all' | 'over-ear' | 'in-ear' | 'speaker'>('all');
  const [selectedDeviceId, setSelectedDeviceId] = useState(HEADPHONE_AUTOEQ_CATALOG[0].id);
  const [aieqTarget, setAieqTarget] = useState('Harman Over-Ear 2018');
  const [aieqBandsCount, setAieqBandsCount] = useState('10');
  const [aieqMaxHz, setAieqMaxHz] = useState('16k');
  const [aieqSampleRate, setAieqSampleRate] = useState('48k');
  const [isApplyingAieq, setIsApplyingAieq] = useState(false);
  const [aieqProfileName, setAieqProfileName] = useState('');
  const [aieqLastResult, setAieqLastResult] = useState<{
    device: string;
    analysis: string;
    bands: number[];
    preampDb: number;
  } | null>(null);

  // Modals (Shortcuts / Blocked / Danger Reset / Taste Reset)
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [capturingShortcutKey, setCapturingShortcutKey] =
    useState<keyof ShortcutBindings | null>(null);
  const [blockedModalOpen, setBlockedModalOpen] = useState(false);
  const [newBlockedLabel, setNewBlockedLabel] = useState('');
  const [newBlockedKind, setNewBlockedKind] = useState<'artist' | 'album' | 'track'>('artist');
  const [confirmLocalReset, setConfirmLocalReset] = useState(false);
  const [confirmTasteReset, setConfirmTasteReset] = useState(false);

  // Drag-and-drop state for sidebar reordering & lyrics providers
  const [dragSidebarId, setDragSidebarId] = useState<SidebarNavItemId | null>(null);
  const [dragProviderId, setDragProviderId] = useState<NativeLyricsProviderId | null>(null);

  // Horizontal Swipe State for switching between the 6 Settings tabs
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const swipeRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    locked: 'none' | 'horizontal' | 'vertical';
  } | null>(null);

  useEffect(() => {
    return globalAudio.subscribe((st) => setAudioState(st));
  }, []);

  // Capture keyboard shortcut rebinding
  useEffect(() => {
    if (!capturingShortcutKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setCapturingShortcutKey(null);
        return;
      }
      const nextKey = e.key === ' ' ? 'Space' : e.key;
      onUpdatePrefs({
        shortcuts: {
          ...prefs.shortcuts,
          [capturingShortcutKey]: nextKey,
        },
      });
      setCapturingShortcutKey(null);
      onStatusToast(
        isJa
          ? `ショートカットを「${nextKey}」に変更しました`
          : `Shortcut updated to "${nextKey}"`
      );
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [capturingShortcutKey, prefs.shortcuts, onUpdatePrefs, onStatusToast, isJa]);

  const activeTabIndex = useMemo(
    () => SETTINGS_TABS.findIndex((t) => t.id === activeTab),
    [activeTab]
  );

  const selectTabByIndex = useCallback(
    (nextIndex: number) => {
      if (nextIndex < 0 || nextIndex >= SETTINGS_TABS.length) return;
      if (nextIndex === activeTabIndex) return;
      setTabDirection(nextIndex > activeTabIndex ? 1 : -1);
      setActiveTab(SETTINGS_TABS[nextIndex].id);
    },
    [activeTabIndex]
  );

  const handleTabSwipeDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!prefs.swipeNavEnabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('input, textarea, select, [data-no-swipe], [draggable="true"]')) return;
      let el: HTMLElement | null = target;
      while (el && el !== e.currentTarget) {
        const st = window.getComputedStyle(el);
        if (
          (st.overflowX === 'auto' || st.overflowX === 'scroll') &&
          el.scrollWidth > el.clientWidth + 6
        ) {
          return;
        }
        el = el.parentElement;
      }
      e.stopPropagation();
      swipeRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startTime: performance.now(),
        locked: 'none',
      };
    },
    [prefs.swipeNavEnabled]
  );

  const handleTabSwipeMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const g = swipeRef.current;
      if (!g || g.pointerId !== e.pointerId) return;
      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;
      if (g.locked === 'none') {
        if (Math.abs(dx) < 14 && Math.abs(dy) < 14) return;
        if (Math.abs(dy) > Math.abs(dx) * 0.8) {
          g.locked = 'vertical';
          return;
        }
        g.locked = 'horizontal';
      }
      if (g.locked !== 'horizontal') return;
      e.stopPropagation();
      const effectiveDx = prefs.swipeNavReversed ? -dx : dx;
      const canLeft = activeTabIndex > 0;
      const canRight = activeTabIndex < SETTINGS_TABS.length - 1;
      if (effectiveDx > 0) {
        setDragOffsetX(canLeft ? Math.min(dx * 0.52, 140) : Math.min(dx * 0.14, 22));
      } else {
        setDragOffsetX(canRight ? Math.max(dx * 0.52, -140) : Math.max(dx * 0.14, -22));
      }
    },
    [prefs.swipeNavReversed, activeTabIndex]
  );

  const handleTabSwipeUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const g = swipeRef.current;
      if (!g || g.pointerId !== e.pointerId) return;
      swipeRef.current = null;
      if (g.locked === 'horizontal') {
        e.stopPropagation();
        const dx = e.clientX - g.startX;
        const elapsed = Math.max(16, performance.now() - g.startTime);
        const velocity = Math.abs(dx) / elapsed;
        const triggered = Math.abs(dx) >= 62 || (velocity >= 0.42 && Math.abs(dx) >= 36);
        if (triggered) {
          // Normal: left→right (dx > 0) goes to LEFT tab (-1); right→left (dx < 0) goes to RIGHT tab (+1)
          const step = prefs.swipeNavReversed ? (dx > 0 ? 1 : -1) : dx > 0 ? -1 : 1;
          selectTabByIndex(activeTabIndex + step);
        }
      }
      setDragOffsetX(0);
    },
    [prefs.swipeNavReversed, activeTabIndex, selectTabByIndex]
  );

  const cardStyle = useMemo<React.CSSProperties>(
    () => ({
      backgroundColor: themePalette.surface,
      borderColor: themePalette.border,
    }),
    [themePalette]
  );

  const selectClass = `rounded-xl border px-3 py-2 text-[13px] outline-none cursor-pointer transition min-w-[136px] ${
    isDark
      ? 'bg-white/[0.06] border-white/[0.12] text-white hover:bg-white/[0.10]'
      : 'bg-slate-900/[0.04] border-slate-900/[0.14] text-slate-900 hover:bg-slate-900/[0.07]'
  }`;

  const inputClass = `rounded-xl border px-3 py-2 text-[13px] outline-none transition ${
    isDark
      ? 'bg-white/[0.05] border-white/[0.12] text-white placeholder:text-white/40 focus:border-white/35'
      : 'bg-slate-900/[0.03] border-slate-900/[0.14] text-slate-900 placeholder:text-slate-400 focus:border-slate-500'
  }`;

  const actionBtnClass = `rounded-xl border px-3.5 py-2 text-[13px] font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
    isDark
      ? 'bg-white/[0.07] border-white/[0.12] text-white hover:bg-white/[0.13]'
      : 'bg-slate-900/[0.05] border-slate-900/[0.14] text-slate-900 hover:bg-slate-900/[0.10]'
  }`;

  const filteredCommunityThemes = useMemo(() => {
    const q = themeSearch.trim().toLowerCase();
    const list = COMMUNITY_MUSIC_THEMES.filter(
      (t) =>
        !q ||
        t.label.toLowerCase().includes(q) ||
        (t.author || '').toLowerCase().includes(q)
    );
    if (themeSort === 'name') {
      return [...list].sort((a, b) => a.label.localeCompare(b.label));
    }
    return [...list].sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
  }, [themeSearch, themeSort]);

  const filteredAieqDevices = useMemo(() => {
    const q = aieqQuery.trim().toLowerCase();
    return HEADPHONE_AUTOEQ_CATALOG.filter((d) => {
      if (aieqTypeFilter !== 'all' && d.type !== aieqTypeFilter) return false;
      if (!q) return true;
      return d.name.toLowerCase().includes(q);
    });
  }, [aieqQuery, aieqTypeFilter]);

  const selectedAieqDevice = useMemo(
    () =>
      HEADPHONE_AUTOEQ_CATALOG.find((d) => d.id === selectedDeviceId) ||
      HEADPHONE_AUTOEQ_CATALOG[0],
    [selectedDeviceId]
  );

  // Execute AIEQ with animated gradient feedback + Glassium AI endpoint
  const handleRunAieq = async () => {
    if (isApplyingAieq) return;
    setIsApplyingAieq(true);
    const startedAt = Date.now();
    const modelName = selectedAieqDevice.name.replace(/\s*\(Rtings\)\s*/i, '').trim();
    const targetPref = aieqTarget.includes('Bass')
      ? 'bass'
      : aieqTarget.includes('Vocal')
      ? 'vocal'
      : aieqTarget.includes('Flat')
      ? 'flat-monitor'
      : 'harman-auto';

    let finalBands = [...selectedAieqDevice.bands];
    let finalPreamp = prefs.aieqAutoPreamp ? selectedAieqDevice.preampDb : 0;
    let analysisText = isJa
      ? `${modelName} の周波数特性を ${aieqTarget} ターゲット（${aieqBandsCount}バンド / ${aieqMaxHz} / ${aieqSampleRate}Hz）へ最適化しました。`
      : `Optimized ${modelName} toward ${aieqTarget} (${aieqBandsCount} bands / ${aieqMaxHz} / ${aieqSampleRate}Hz).`;

    try {
      const res = await backendFetch('/api/music/ai-eq', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          speakerModel: modelName,
          preference: targetPref,
          genre: currentTrackGenre,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.bands) && data.bands.length === 10) {
          finalBands = data.bands;
          if (prefs.aieqAutoPreamp && typeof data.preampDb === 'number') {
            finalPreamp = data.preampDb;
          }
          if (data.acousticAnalysis) {
            analysisText = data.acousticAnalysis;
          }
        }
      }
    } catch {
      // keep curated catalog curve cleanly on offline/network error
    }

    // Ensure the flowing gradient animation is clearly visible when applying
    const elapsed = Date.now() - startedAt;
    if (elapsed < 950) {
      await new Promise((r) => window.setTimeout(r, 950 - elapsed));
    }

    globalAudio.setEqualizer({
      enabled: true,
      bands: finalBands,
      preampDb: finalPreamp,
      presetName: `AIEQ: ${modelName}`,
      speakerModel: modelName,
      aiAnalysis: analysisText,
    });
    setAieqLastResult({
      device: modelName,
      analysis: analysisText,
      bands: finalBands,
      preampDb: finalPreamp,
    });
    setAieqProfileName(`${modelName} (${aieqTarget.split(' ')[0]})`);
    setIsApplyingAieq(false);
    onStatusToast(
      isJa
        ? `AIEQ適用完了: 「${modelName}」を最適化しました`
        : `AIEQ applied: optimized for ${modelName}`
    );
  };

  const handleSaveAieqProfile = () => {
    const cleanName = aieqProfileName.trim();
    if (!cleanName || !aieqLastResult) return;
    const nextProfile = {
      id: `aieq-${Date.now()}`,
      name: cleanName,
      deviceModel: aieqLastResult.device,
      target: aieqTarget,
      bands: [...aieqLastResult.bands],
      preampDb: aieqLastResult.preampDb,
      createdAt: Date.now(),
    };
    onUpdatePrefs({
      savedAieqProfiles: [nextProfile, ...prefs.savedAieqProfiles].slice(0, 20),
    });
    setAieqProfileName('');
    onStatusToast(
      isJa ? `プロファイル「${cleanName}」を保存しました` : `Saved profile "${cleanName}"`
    );
  };

  const handlePickFolderLabel = async (kind: 'download' | 'local') => {
    if (kind === 'local') {
      onOpenLocalMediaTab();
      return;
    }
    const picker = (
      window as unknown as {
        showDirectoryPicker?: () => Promise<{ name: string }>;
      }
    ).showDirectoryPicker;
    if (typeof picker === 'function') {
      try {
        const dir = await picker();
        if (dir?.name) {
          onUpdatePrefs({ downloadFolderLabel: dir.name });
          onStatusToast(
            isJa
              ? `ダウンロードフォルダを「${dir.name}」に設定しました`
              : `Download folder set to "${dir.name}"`
          );
          return;
        }
      } catch {
        // user cancelled
        return;
      }
    }
    onStatusToast(
      isJa
        ? 'このブラウザでは既定のダウンロードフォルダが使用されます'
        : 'Browser default download folder will be used'
    );
  };

  const handleMoveSidebarItem = (fromId: SidebarNavItemId, toId: SidebarNavItemId) => {
    if (fromId === toId) return;
    const order = [...prefs.sidebarOrder];
    const fromIdx = order.indexOf(fromId);
    const toIdx = order.indexOf(toId);
    if (fromIdx < 0 || toIdx < 0) return;
    order.splice(fromIdx, 1);
    order.splice(toIdx, 0, fromId);
    onUpdatePrefs({ sidebarOrder: order });
  };

  const handleMoveProvider = (
    fromId: NativeLyricsProviderId,
    toId: NativeLyricsProviderId
  ) => {
    if (fromId === toId) return;
    const order = [...lyricsEngineSettings.providerOrder];
    const fromIdx = order.indexOf(fromId);
    const toIdx = order.indexOf(toId);
    if (fromIdx < 0 || toIdx < 0) return;
    order.splice(fromIdx, 1);
    order.splice(toIdx, 0, fromId);
    onUpdateLyricsEngineSettings({ providerOrder: order }, true);
  };

  const handleAddBlockedItem = () => {
    const label = newBlockedLabel.trim();
    if (!label) return;
    const entry = {
      id: `blk-${Date.now()}`,
      kind: newBlockedKind,
      label,
      addedAt: Date.now(),
    };
    onUpdatePrefs({ blockedItems: [entry, ...prefs.blockedItems] });
    setNewBlockedLabel('');
  };

  return (
    <div className="max-w-5xl mx-auto pb-10 space-y-5">
      {/* Top 6-Tab Underline Navigation Bar (matches screenshot exactly) */}
      <div
        className={`flex items-center gap-6 overflow-x-auto border-b px-1 scrollbar-none ${
          isDark ? 'border-white/[0.10]' : 'border-slate-900/[0.10]'
        }`}
        role="tablist"
        aria-label={isJa ? '設定タブ' : 'Settings tabs'}
      >
        {SETTINGS_TABS.map((tab, idx) => {
          const isActive = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => selectTabByIndex(idx)}
              className={`relative py-3 text-[15px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isActive
                  ? isDark
                    ? 'text-white font-semibold'
                    : 'text-slate-950 font-semibold'
                  : isDark
                  ? 'text-white/55 hover:text-white/85'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <span>{isJa ? tab.labelJa : tab.labelEn}</span>
              {isActive && (
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: 'var(--music-accent, #ffffff)' }}
                  className="absolute inset-x-0 bottom-0 h-[2px] rounded-full"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Swipeable Tab Content Viewport */}
      <div
        onPointerDown={handleTabSwipeDown}
        onPointerMove={handleTabSwipeMove}
        onPointerUp={handleTabSwipeUp}
        onPointerCancel={handleTabSwipeUp}
        className="touch-pan-y select-none overflow-x-hidden"
      >
        <div
          style={{
            transform: dragOffsetX !== 0 ? `translate3d(${dragOffsetX}px, 0, 0)` : undefined,
            transition:
              dragOffsetX === 0 ? 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)' : 'none',
          }}
        >
          <AnimatePresence mode="wait" initial={false} custom={tabDirection}>
            <motion.div
              key={activeTab}
              custom={tabDirection}
              initial={
                liteMode ? { opacity: 1, x: 0 } : { opacity: 0, x: tabDirection > 0 ? 32 : -32 }
              }
              animate={{ opacity: 1, x: 0 }}
              exit={
                liteMode ? { opacity: 1, x: 0 } : { opacity: 0, x: tabDirection > 0 ? -24 : 24 }
              }
              transition={{ duration: liteMode ? 0 : 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-6 pt-1"
            >
              {/* ============================================================
                  TAB 1: 外観 (APPEARANCE)
                 ============================================================ */}
              {activeTab === 'appearance' && (
                <>
                  {/* テーマ */}
                  <SettingsSection
                    title={isJa ? 'テーマ' : 'Theme'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <div className="p-4 sm:p-5 space-y-5">
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
                        {CORE_MUSIC_THEMES.map((theme) => {
                          const selected = prefs.themeId === theme.id;
                          return (
                            <button
                              key={theme.id}
                              type="button"
                              onClick={() => onUpdatePrefs({ themeId: theme.id })}
                              style={
                                selected
                                  ? {
                                      backgroundColor: 'var(--music-accent, #ffffff)',
                                      color: 'var(--music-accent-fg, #09090b)',
                                      borderColor: 'var(--music-accent, #ffffff)',
                                    }
                                  : undefined
                              }
                              className={`music-alive-btn h-14 px-2 rounded-xl border text-[12.5px] font-medium cursor-pointer flex items-center justify-center text-center leading-tight ${
                                selected
                                  ? 'font-bold shadow-sm'
                                  : isDark
                                  ? 'bg-white/[0.03] border-white/[0.10] text-white/85 hover:bg-white/[0.08]'
                                  : 'bg-slate-900/[0.03] border-slate-900/[0.12] text-slate-800 hover:bg-slate-900/[0.07]'
                              }`}
                            >
                              {isJa ? theme.labelJa || theme.label : theme.label}
                            </button>
                          );
                        })}
                      </div>

                      {prefs.themeId === 'custom' && (
                        <div
                          className={`grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t ${
                            isDark ? 'border-white/[0.08]' : 'border-slate-900/[0.08]'
                          }`}
                        >
                          <label className="flex items-center justify-between gap-2 text-xs">
                            <span className="opacity-70">{isJa ? '背景色' : 'Background'}</span>
                            <input
                              type="color"
                              value={prefs.customThemeBg}
                              onChange={(e) => onUpdatePrefs({ customThemeBg: e.target.value })}
                              className="w-9 h-7 rounded cursor-pointer bg-transparent border-0"
                            />
                          </label>
                          <label className="flex items-center justify-between gap-2 text-xs">
                            <span className="opacity-70">{isJa ? 'カード色' : 'Surface'}</span>
                            <input
                              type="color"
                              value={prefs.customThemeSurface}
                              onChange={(e) =>
                                onUpdatePrefs({ customThemeSurface: e.target.value })
                              }
                              className="w-9 h-7 rounded cursor-pointer bg-transparent border-0"
                            />
                          </label>
                          <label className="flex items-center justify-between gap-2 text-xs">
                            <span className="opacity-70">{isJa ? 'アクセント色' : 'Accent'}</span>
                            <input
                              type="color"
                              value={prefs.customThemeAccent}
                              onChange={(e) =>
                                onUpdatePrefs({ customThemeAccent: e.target.value })
                              }
                              className="w-9 h-7 rounded cursor-pointer bg-transparent border-0"
                            />
                          </label>
                        </div>
                      )}

                      {/* THEME GALLERY */}
                      <div className="space-y-2.5">
                        <div
                          className={`text-[11px] font-medium tracking-wider ${
                            isDark ? 'text-white/48' : 'text-slate-500'
                          }`}
                        >
                          THEME GALLERY
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          {THEME_GALLERY_ITEMS.map((item) => {
                            const selected = prefs.themeId === item.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => onUpdatePrefs({ themeId: item.id })}
                                style={
                                  selected
                                    ? {
                                        backgroundColor: 'var(--music-accent, #ffffff)',
                                        color: 'var(--music-accent-fg, #09090b)',
                                        borderColor: 'var(--music-accent, #ffffff)',
                                      }
                                    : undefined
                                }
                                className={`music-alive-btn h-11 px-3.5 rounded-xl border text-left text-[13px] font-medium flex items-center justify-between gap-2 cursor-pointer ${
                                  selected
                                    ? 'font-bold shadow-sm'
                                    : isDark
                                    ? 'bg-white/[0.03] border-white/[0.10] text-white/85 hover:bg-white/[0.08]'
                                    : 'bg-slate-900/[0.03] border-slate-900/[0.12] text-slate-800 hover:bg-slate-900/[0.07]'
                                }`}
                              >
                                <span>{item.label}</span>
                                <span className="flex items-center gap-0.5 shrink-0">
                                  {item.previewSwatches.slice(0, 3).map((hex, i) => (
                                    <span
                                      key={i}
                                      className="w-2.5 h-2.5 rounded-full border border-white/20"
                                      style={{ backgroundColor: hex }}
                                    />
                                  ))}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* COMMUNITY THEMES */}
                      <div className="space-y-3">
                        <div
                          className={`text-[11px] font-medium tracking-wider ${
                            isDark ? 'text-white/48' : 'text-slate-500'
                          }`}
                        >
                          COMMUNITY THEMES
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="relative flex-1 min-w-[200px]">
                            <Search
                              size={15}
                              className="absolute left-3 top-1/2 -translate-y-1/2 opacity-45"
                            />
                            <input
                              type="text"
                              value={themeSearch}
                              onChange={(e) => setThemeSearch(e.target.value)}
                              placeholder={isJa ? 'テーマを検索' : 'Search themes'}
                              className={`${inputClass} w-full pl-9`}
                            />
                          </div>
                          <select
                            value={themeSort}
                            onChange={(e) =>
                              setThemeSort(e.target.value as 'popular' | 'name')
                            }
                            className={selectClass}
                            aria-label={isJa ? '並び順' : 'Sort themes'}
                          >
                            <option value="popular">Popular</option>
                            <option value="name">Name</option>
                          </select>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
                          {filteredCommunityThemes
                            .slice(0, visibleCommunityCount)
                            .map((item) => {
                              const selected = prefs.themeId === item.id;
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => onUpdatePrefs({ themeId: item.id })}
                                  className={`p-3 rounded-xl border text-left transition cursor-pointer space-y-2 ${
                                    selected
                                      ? isDark
                                        ? 'border-white bg-white/[0.10]'
                                        : 'border-slate-900 bg-slate-900/[0.08]'
                                      : isDark
                                      ? 'border-white/[0.09] bg-white/[0.03] hover:bg-white/[0.07]'
                                      : 'border-slate-900/[0.10] bg-slate-900/[0.02] hover:bg-slate-900/[0.06]'
                                  }`}
                                >
                                  <div className="text-[13px] font-medium truncate">
                                    {item.label}
                                  </div>
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] opacity-55 truncate">
                                      {item.author}
                                    </span>
                                    <span className="flex items-center gap-1 shrink-0">
                                      {item.previewSwatches.map((hex, i) => (
                                        <span
                                          key={i}
                                          className="w-3 h-3 rounded-full border border-white/15"
                                          style={{ backgroundColor: hex }}
                                        />
                                      ))}
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                        </div>

                        {visibleCommunityCount < filteredCommunityThemes.length && (
                          <div className="flex justify-center pt-1">
                            <button
                              type="button"
                              onClick={() => setVisibleCommunityCount((c) => c + 4)}
                              className={actionBtnClass}
                            >
                              Load more
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </SettingsSection>

                  {/* 文字 */}
                  <SettingsSection
                    title={isJa ? '文字' : 'Typography'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? 'フォント' : 'Font'}
                      description={
                        isJa
                          ? 'アプリ全体で使用するフォントを選択します'
                          : 'Choose the font source for Glassium Music'
                      }
                      isDark={isDark}
                      right={
                        <select
                          value={prefs.fontSource}
                          onChange={(e) =>
                            onUpdatePrefs({
                              fontSource: e.target.value as MusicPreferences['fontSource'],
                            })
                          }
                          className={selectClass}
                        >
                          <option value="preset">{isJa ? 'プリセット' : 'Preset'}</option>
                          <option value="google">Google Fonts</option>
                          <option value="url">URL</option>
                        </select>
                      }
                    />
                    {prefs.fontSource === 'preset' ? (
                      <SettingsRow
                        label={isJa ? 'プリセット' : 'Preset'}
                        description={
                          isJa
                            ? 'Glassium Music 画面全体に即時反映されます'
                            : 'Applied immediately across Glassium Music'
                        }
                        isDark={isDark}
                        right={
                          <select
                            value={prefs.fontPresetId}
                            onChange={(e) =>
                              onUpdatePrefs({ fontPresetId: e.target.value })
                            }
                            className={selectClass}
                          >
                            {MUSIC_FONT_PRESETS.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.label}
                              </option>
                            ))}
                          </select>
                        }
                      />
                    ) : (
                      <SettingsRow
                        label={
                          prefs.fontSource === 'google'
                            ? 'Google Fonts 名'
                            : isJa
                            ? 'フォント名 & URL'
                            : 'Font Name & URL'
                        }
                        isDark={isDark}
                        right={
                          <input
                            type="text"
                            value={prefs.customFontName}
                            onChange={(e) =>
                              onUpdatePrefs({ customFontName: e.target.value })
                            }
                            placeholder="e.g. Syne, Noto Sans JP"
                            className={`${inputClass} w-48 sm:w-60`}
                          />
                        }
                      />
                    )}
                    <SettingsRow
                      label={isJa ? 'フォントサイズ' : 'Font Size'}
                      description={
                        isJa
                          ? '表示スケールを調整（50〜200%）'
                          : 'Adjust text scale (50–200%)'
                      }
                      isDark={isDark}
                      right={
                        <div className="flex items-center gap-2.5" data-no-swipe>
                          <input
                            type="range"
                            min={50}
                            max={200}
                            step={5}
                            value={prefs.fontSizePercent}
                            onChange={(e) =>
                              onUpdatePrefs({ fontSizePercent: Number(e.target.value) })
                            }
                            className="mono-settings-slider w-28 sm:w-40"
                          />
                          <span className="w-11 text-right text-[13px] font-mono tabular-nums opacity-80">
                            {prefs.fontSizePercent}%
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdatePrefs({ fontSizePercent: 100 })}
                            title={isJa ? 'リセット' : 'Reset'}
                            className={`p-1.5 rounded-lg transition cursor-pointer ${
                              isDark ? 'hover:bg-white/10' : 'hover:bg-slate-900/10'
                            }`}
                          >
                            <RotateCcw size={14} />
                          </button>
                        </div>
                      }
                    />
                  </SettingsSection>

                  {/* エフェクト */}
                  <SettingsSection
                    title={isJa ? 'エフェクト' : 'Effects'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? 'ダイナミックカラー' : 'Dynamic Color'}
                      description={
                        isJa
                          ? '再生中アルバムのアートワークからアクセント色を抽出します'
                          : 'Extract accent color from the playing artwork'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.dynamicColor}
                          onChange={(v) => onUpdatePrefs({ dynamicColor: v })}
                          ariaLabel="Dynamic Color"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'アルバムカバーの背景' : 'Album Cover Background'}
                      description={
                        isJa
                          ? 'プレーヤーや詳細画面にアートワーク由来の背景を表示します'
                          : 'Show blurred artwork backdrop behind player views'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.albumCoverBackground}
                          onChange={(v) => onUpdatePrefs({ albumCoverBackground: v })}
                          ariaLabel="Album Cover Background"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? '波形シークバー（試験的）' : 'Waveform Seekbar (Beta)'}
                      description={
                        isJa
                          ? '下部プレーヤーのシークバーを波形表示に切り替えます'
                          : 'Display waveform bars on the bottom seekbar'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.waveformSeekbar}
                          onChange={(v) => onUpdatePrefs({ waveformSeekbar: v })}
                          ariaLabel="Waveform Seekbar"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'ぼかし効果を無効化' : 'Disable Blur Effects'}
                      description={
                        isJa
                          ? 'Glass表現のぼかしを無効にして描画負荷を軽減します'
                          : 'Disable backdrop blur for lighter performance'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.disableBlur}
                          onChange={(v) => onUpdatePrefs({ disableBlur: v })}
                          ariaLabel="Disable Blur Effects"
                          isDark={isDark}
                        />
                      }
                    />
                  </SettingsSection>

                  {/* 全画面プレーヤー */}
                  <SettingsSection
                    title={isJa ? '全画面プレーヤー' : 'Fullscreen Player'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? 'カバークリック時の動作' : 'Cover Click Action'}
                      isDark={isDark}
                      right={
                        <select
                          value={prefs.fullscreenCoverAction}
                          onChange={(e) =>
                            onUpdatePrefs({
                              fullscreenCoverAction:
                                e.target.value as MusicPreferences['fullscreenCoverAction'],
                            })
                          }
                          className={selectClass}
                        >
                          <option value="lyrics">{isJa ? '歌詞を表示' : 'Toggle Lyrics'}</option>
                          <option value="play-pause">{isJa ? '再生 / 一時停止' : 'Play / Pause'}</option>
                          <option value="zoom">{isJa ? '拡大表示' : 'Zoom Cover'}</option>
                          <option value="none">{isJa ? '何もしない' : 'None'}</option>
                        </select>
                      }
                    />
                    <SettingsRow
                      label={isJa ? '正方形のアルバムカバー' : 'Square Album Cover'}
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.squareAlbumCover}
                          onChange={(v) => onUpdatePrefs({ squareAlbumCover: v })}
                          ariaLabel="Square Album Cover"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'CD風アルバムカバー' : 'CD-Style Spinning Cover'}
                      description={
                        isJa
                          ? 'Glassium 物理メディア演出（回転ディスク）を有効にします'
                          : 'Use Glassium physical spinning disc styling'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.cdAlbumCover}
                          onChange={(v) => onUpdatePrefs({ cdAlbumCover: v })}
                          ariaLabel="CD-Style Album Cover"
                          isDark={isDark}
                        />
                      }
                    />
                  </SettingsSection>

                  {/* ビジュアライザー */}
                  <SettingsSection
                    title={isJa ? 'ビジュアライザー' : 'Visualizer'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? '全画面ビジュアライザー' : 'Fullscreen Visualizer'}
                      description={
                        isJa
                          ? 'Glassium MusicAudioVisualizerCanvas を全画面背景で描画'
                          : 'Render Glassium audio-reactive visualizer canvas'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.visualizerEnabled}
                          onChange={(v) => onUpdatePrefs({ visualizerEnabled: v })}
                          ariaLabel="Fullscreen Visualizer"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'ビジュアライザーのスタイル' : 'Visualizer Style'}
                      isDark={isDark}
                      right={
                        <select
                          value={prefs.visualizerPreset}
                          onChange={(e) =>
                            onUpdatePrefs({
                              visualizerPreset: e.target.value as VisualizerPresetId,
                            })
                          }
                          className={selectClass}
                        >
                          {VISUALIZER_PRESETS.map((v) => (
                            <option key={v.id} value={v.id}>
                              {isJa ? v.labelJa : v.labelEn}
                            </option>
                          ))}
                        </select>
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'ビジュアライザーのモード' : 'Visualizer Mode'}
                      isDark={isDark}
                      right={
                        <select
                          value={prefs.visualizerMode}
                          onChange={(e) =>
                            onUpdatePrefs({
                              visualizerMode: e.target.value as MusicPreferences['visualizerMode'],
                            })
                          }
                          className={selectClass}
                        >
                          <option value="ambient">{isJa ? 'アンビエント' : 'Ambient'}</option>
                          <option value="spectrum">{isJa ? 'スペクトラム' : 'Spectrum'}</option>
                          <option value="pulse">{isJa ? 'パルス' : 'Pulse'}</option>
                        </select>
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'スマート強度' : 'Smart Intensity'}
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.visualizerSmartIntensity}
                          onChange={(v) => onUpdatePrefs({ visualizerSmartIntensity: v })}
                          ariaLabel="Smart Intensity"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'ビジュアライザーの感度' : 'Visualizer Sensitivity'}
                      isDark={isDark}
                      right={
                        <div className="flex items-center gap-2.5" data-no-swipe>
                          <input
                            type="range"
                            min={20}
                            max={200}
                            step={5}
                            value={prefs.visualizerSensitivity}
                            onChange={(e) =>
                              onUpdatePrefs({ visualizerSensitivity: Number(e.target.value) })
                            }
                            className="mono-settings-slider w-28 sm:w-40"
                          />
                          <span className="w-11 text-right text-[13px] font-mono tabular-nums opacity-80">
                            {prefs.visualizerSensitivity}%
                          </span>
                        </div>
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'ビジュアライザーの明るさ' : 'Visualizer Brightness'}
                      isDark={isDark}
                      right={
                        <div className="flex items-center gap-2.5" data-no-swipe>
                          <input
                            type="range"
                            min={30}
                            max={150}
                            step={5}
                            value={prefs.visualizerBrightness}
                            onChange={(e) =>
                              onUpdatePrefs({ visualizerBrightness: Number(e.target.value) })
                            }
                            className="mono-settings-slider w-28 sm:w-40"
                          />
                          <span className="w-11 text-right text-[13px] font-mono tabular-nums opacity-80">
                            {prefs.visualizerBrightness}%
                          </span>
                        </div>
                      }
                    />
                  </SettingsSection>
                </>
              )}

              {/* ============================================================
                  TAB 2: インターフェース (INTERFACE)
                 ============================================================ */}
              {activeTab === 'interface' && (
                <>
                  {/* 言語 */}
                  <SettingsSection
                    title={isJa ? '言語' : 'Language'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? '言語' : 'Language'}
                      description={
                        isJa
                          ? 'Glassium OS の言語設定または個別指定を選択します'
                          : 'Follow Glassium OS language or override for Music'
                      }
                      isDark={isDark}
                      right={
                        <select
                          value={prefs.languageOverride}
                          onChange={(e) =>
                            onUpdatePrefs({
                              languageOverride: e.target.value as MusicPreferences['languageOverride'],
                            })
                          }
                          className={selectClass}
                        >
                          <option value="system">
                            {isJa ? 'システムのデフォルト' : 'System Default'}
                          </option>
                          <option value="ja">日本語</option>
                          <option value="en">English</option>
                        </select>
                      }
                    />
                  </SettingsSection>

                  {/* ホームページ（編集部のおすすめは除外しGlassiumブレンドミックス対応） */}
                  <SettingsSection
                    title={isJa ? 'ホームページ' : 'Home Page'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? 'おすすめの曲（ブレンドミックス）を表示' : 'Show Blended Mix Songs'}
                      description={
                        isJa
                          ? '雰囲気が似た新曲・同じ歌手・コラボ曲を混ぜて表示'
                          : 'Mix similar vibes, same artists, and collaborations'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.showRecommendedSongs}
                          onChange={(v) => onUpdatePrefs({ showRecommendedSongs: v })}
                          ariaLabel="Show Recommended Songs"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'おすすめのアルバムを表示' : 'Show Recommended Albums'}
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.showRecommendedAlbums}
                          onChange={(v) => onUpdatePrefs({ showRecommendedAlbums: v })}
                          ariaLabel="Show Recommended Albums"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'おすすめのアーティストを表示' : 'Show Recommended Artists'}
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.showRecommendedArtists}
                          onChange={(v) => onUpdatePrefs({ showRecommendedArtists: v })}
                          ariaLabel="Show Recommended Artists"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? '「もう一度聴く」を表示' : 'Show Listen Again'}
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.showListenAgain}
                          onChange={(v) => onUpdatePrefs({ showListenAgain: v })}
                          ariaLabel="Show Listen Again"
                          isDark={isDark}
                        />
                      }
                    />
                  </SettingsSection>

                  {/* カードと曲 */}
                  <SettingsSection
                    title={isJa ? 'カードと曲' : 'Cards & Tracks'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? 'アーティストをコンパクト表示' : 'Compact Artist Cards'}
                      description={
                        isJa
                          ? 'アーティストカードを横長のコンパクトレイアウトで表示します'
                          : 'Render artist cards in a compact horizontal layout'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.compactArtists}
                          onChange={(v) => onUpdatePrefs({ compactArtists: v })}
                          ariaLabel="Compact Artists"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'アルバムをコンパクト表示' : 'Compact Album Cards'}
                      description={
                        isJa
                          ? 'アルバムカードを横長のコンパクトレイアウトで表示します'
                          : 'Render album cards in a compact horizontal layout'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.compactAlbums}
                          onChange={(v) => onUpdatePrefs({ compactAlbums: v })}
                          ariaLabel="Compact Albums"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? '音質バッジを表示' : 'Show Quality Badge'}
                      description={
                        isJa
                          ? '再生中のフォーマットを表示します（例: FLAC 16/44.1）'
                          : 'Show active audio format badge on the player bar'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.showQualityBadge}
                          onChange={(v) => onUpdatePrefs({ showQualityBadge: v })}
                          ariaLabel="Show Quality Badge"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'アルバムのリリース年' : 'Album Release Year'}
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.showAlbumReleaseYear}
                          onChange={(v) => onUpdatePrefs({ showAlbumReleaseYear: v })}
                          ariaLabel="Album Release Year"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'アルバムの曲をお気に入りに追加' : 'Like All Tracks With Album'}
                      description={
                        isJa
                          ? 'アルバムをお気に入り登録すると全曲を「お気に入りの曲」にも追加します'
                          : 'Automatically like album songs when liking an album'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.favoriteAlbumTracks}
                          onChange={(v) => onUpdatePrefs({ favoriteAlbumTracks: v })}
                          ariaLabel="Favorite Album Tracks"
                          isDark={isDark}
                        />
                      }
                    />
                  </SettingsSection>

                  {/* 再生中 & 歌詞プロバイダー */}
                  <SettingsSection
                    title={isJa ? '再生中' : 'Now Playing'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? 'アルバムアートクリック時の動作' : 'Artwork Click Action'}
                      isDark={isDark}
                      right={
                        <select
                          value={prefs.nowPlayingArtworkAction}
                          onChange={(e) =>
                            onUpdatePrefs({
                              nowPlayingArtworkAction:
                                e.target.value as MusicPreferences['nowPlayingArtworkAction'],
                            })
                          }
                          className={selectClass}
                        >
                          <option value="fullscreen">{isJa ? '全画面歌詞を開く' : 'Open Fullscreen Lyrics'}</option>
                          <option value="play-pause">{isJa ? '再生 / 一時停止' : 'Play / Pause'}</option>
                          <option value="album">{isJa ? 'アルバムへ移動' : 'Open Album'}</option>
                          <option value="none">{isJa ? '何もしない' : 'None'}</option>
                        </select>
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'ローマ字歌詞' : 'Romanized Lyrics'}
                      description={
                        isJa
                          ? '対応楽曲で歌詞のローマ字表記を表示します'
                          : 'Show romanized lines when available'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.romanizedLyrics}
                          onChange={(v) => onUpdatePrefs({ romanizedLyrics: v })}
                          ariaLabel="Romanized Lyrics"
                          isDark={isDark}
                        />
                      }
                    />
                    <div className="px-4 sm:px-5 py-4 space-y-3" data-no-swipe>
                      <div>
                        <div className="text-[14px] font-medium">
                          {isJa ? '歌詞同期エンジン & プロバイダー' : 'Lyrics Sync Engine & Providers'}
                        </div>
                        <p className={`text-[12px] mt-0.5 ${isDark ? 'text-white/50' : 'text-slate-500'}`}>
                          {isJa
                            ? 'am-Lyrics / ネイティブ複数ソース / LRCLIB の切替と優先順をドラッグで並べ替えられます'
                            : 'Switch sync engines and drag to reorder Glassium lyrics providers'}
                        </p>
                      </div>
                      <LyricsSyncModeSwitcher
                        mode={lyricsEngineSettings.syncEngineMode}
                        onChangeMode={onChangeSyncEngineMode}
                        isDark={isDark}
                        isJa={isJa}
                      />
                      <div
                        className={`rounded-xl border divide-y overflow-hidden ${
                          isDark ? 'border-white/[0.08] divide-white/[0.07]' : 'border-slate-900/[0.10] divide-slate-900/[0.07]'
                        }`}
                      >
                        {lyricsEngineSettings.providerOrder.map((provId, idx) => {
                          const meta = NATIVE_PROVIDER_META[provId];
                          const enabled = lyricsEngineSettings.enabledProviders[provId];
                          const isBase = provId === 'lrclib';
                          return (
                            <div
                              key={provId}
                              draggable
                              onDragStart={() => setDragProviderId(provId)}
                              onDragOver={(e) => e.preventDefault()}
                              onDrop={() => {
                                if (dragProviderId) handleMoveProvider(dragProviderId, provId);
                                setDragProviderId(null);
                              }}
                              className={`px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                                isDark ? 'bg-white/[0.02] hover:bg-white/[0.05]' : 'bg-slate-900/[0.01] hover:bg-slate-900/[0.04]'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <GripVertical size={15} className="opacity-40 cursor-grab shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-[13px] font-medium flex items-center gap-2">
                                    <span>{meta.label}</span>
                                    <span className="text-[11px] opacity-45 font-mono tabular-nums">
                                      #{idx + 1}
                                    </span>
                                  </div>
                                  <div className="text-[11px] opacity-50 truncate">
                                    {isJa ? meta.descJa : meta.descEn}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() =>
                                    handleMoveProvider(
                                      provId,
                                      lyricsEngineSettings.providerOrder[idx - 1]
                                    )
                                  }
                                  className="p-1 rounded hover:bg-white/10 disabled:opacity-25 cursor-pointer"
                                  aria-label={isJa ? '上へ' : 'Move up'}
                                >
                                  <ArrowUp size={13} />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === lyricsEngineSettings.providerOrder.length - 1}
                                  onClick={() =>
                                    handleMoveProvider(
                                      provId,
                                      lyricsEngineSettings.providerOrder[idx + 1]
                                    )
                                  }
                                  className="p-1 rounded hover:bg-white/10 disabled:opacity-25 cursor-pointer"
                                  aria-label={isJa ? '下へ' : 'Move down'}
                                >
                                  <ArrowDown size={13} />
                                </button>
                                <ToggleSwitch
                                  checked={enabled}
                                  disabled={isBase}
                                  onChange={(v) =>
                                    onUpdateLyricsEngineSettings(
                                      {
                                        enabledProviders: {
                                          ...lyricsEngineSettings.enabledProviders,
                                          [provId]: v,
                                        },
                                      },
                                      true
                                    )
                                  }
                                  ariaLabel={meta.label}
                                  isDark={isDark}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </SettingsSection>

                  {/* ナビゲーション & スワイプ設定 */}
                  <SettingsSection
                    title={isJa ? 'ナビゲーション' : 'Navigation'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? 'スワイプでページ移動' : 'Swipe Page Navigation'}
                      description={
                        isJa
                          ? '設定タブや音楽アプリ内の横スワイプでページを移動します（左→右で左のページ、右→左で右のページ）'
                          : 'Swipe horizontally across Settings tabs and music views to move between pages'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.swipeNavEnabled}
                          onChange={(v) => onUpdatePrefs({ swipeNavEnabled: v })}
                          ariaLabel="Swipe Page Navigation"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'スワイプ方向を反転' : 'Reverse Swipe Direction'}
                      description={
                        isJa
                          ? 'オンにすると左→右で右のページ、右→左で左のページへ移動します'
                          : 'Swap left and right swipe page navigation directions'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.swipeNavReversed}
                          disabled={!prefs.swipeNavEnabled}
                          onChange={(v) => onUpdatePrefs({ swipeNavReversed: v })}
                          ariaLabel="Reverse Swipe Direction"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'ページ移動時にパネルを閉じる' : 'Close Panels on Navigate'}
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.closePanelOnNavigate}
                          onChange={(v) => onUpdatePrefs({ closePanelOnNavigate: v })}
                          ariaLabel="Close Panels on Navigate"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? '「戻る」で先にパネルを閉じる' : 'Back Closes Panels First'}
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.backClosesPanelFirst}
                          onChange={(v) => onUpdatePrefs({ backClosesPanelFirst: v })}
                          ariaLabel="Back Closes Panels First"
                          isDark={isDark}
                        />
                      }
                    />
                  </SettingsSection>

                  {/* サイドバーの項目 */}
                  <SettingsSection
                    title={isJa ? 'サイドバーの項目' : 'Sidebar Items'}
                    subtitle={
                      isJa
                        ? 'サイドバーに表示するリンクを選び、ドラッグまたは上下ボタンで並べ替えます'
                        : 'Toggle and reorder sidebar navigation items'
                    }
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    {prefs.sidebarOrder.map((id, idx) => {
                      const meta = SIDEBAR_ITEM_META[id];
                      const visible = prefs.sidebarVisible[id] ?? true;
                      const isLocked = id === 'settings';
                      return (
                        <div
                          key={id}
                          draggable
                          data-no-swipe
                          onDragStart={() => setDragSidebarId(id)}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={() => {
                            if (dragSidebarId) handleMoveSidebarItem(dragSidebarId, id);
                            setDragSidebarId(null);
                          }}
                          className={`px-4 sm:px-5 py-3 flex items-center justify-between gap-3 transition ${
                            isDark ? 'hover:bg-white/[0.03]' : 'hover:bg-slate-900/[0.03]'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <GripVertical size={16} className="opacity-40 cursor-grab shrink-0" />
                            <span className="text-[14px] font-medium truncate">
                              {isJa ? meta.labelJa : meta.labelEn}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveSidebarItem(id, prefs.sidebarOrder[idx - 1])}
                              className="p-1.5 rounded-lg hover:bg-white/10 disabled:opacity-25 cursor-pointer"
                              aria-label={isJa ? '上へ' : 'Move up'}
                            >
                              <ArrowUp size={13} />
                            </button>
                            <button
                              type="button"
                              disabled={idx === prefs.sidebarOrder.length - 1}
                              onClick={() => handleMoveSidebarItem(id, prefs.sidebarOrder[idx + 1])}
                              className="p-1.5 rounded-lg hover:bg-white/10 disabled:opacity-25 cursor-pointer"
                              aria-label={isJa ? '下へ' : 'Move down'}
                            >
                              <ArrowDown size={13} />
                            </button>
                            <ToggleSwitch
                              checked={isLocked ? true : visible}
                              disabled={isLocked}
                              onChange={(v) =>
                                onUpdatePrefs({
                                  sidebarVisible: { ...prefs.sidebarVisible, [id]: v },
                                })
                              }
                              ariaLabel={isJa ? meta.labelJa : meta.labelEn}
                              isDark={isDark}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </SettingsSection>
                </>
              )}

              {/* ============================================================
                  TAB 3: オーディオ (AUDIO)
                 ============================================================ */}
              {activeTab === 'audio' && (
                <>
                  {/* 再生 */}
                  <SettingsSection
                    title={isJa ? '再生' : 'Playback'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? 'デバイス間で同期' : 'Sync Across Devices'}
                      description={
                        isJa
                          ? 'Glassium Connect でログイン中のデバイス間に再生状態を同期し、出力先を切り替えられます'
                          : 'Sync playback across signed-in devices via Glassium Connect'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.syncAcrossDevices}
                          onChange={(v) => onUpdatePrefs({ syncAcrossDevices: v })}
                          ariaLabel="Sync Across Devices"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'デバイス名' : 'Device Name'}
                      description={
                        isJa
                          ? '他のデバイスに表示されるこのデバイスの名前'
                          : 'Name shown to other devices on Glassium Connect'
                      }
                      isDark={isDark}
                      right={
                        <input
                          type="text"
                          value={prefs.deviceName}
                          onChange={(e) => onUpdatePrefs({ deviceName: e.target.value })}
                          className={`${inputClass} w-44 sm:w-56`}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'ストリーミング音質' : 'Streaming Quality'}
                      description={
                        isJa
                          ? 'ストリーミング再生のデフォルト音質'
                          : 'Default quality for streaming playback'
                      }
                      isDark={isDark}
                      right={
                        <select
                          value={musicSettings.streamingQuality}
                          onChange={(e) =>
                            onUpdateMusicSettings({
                              streamingQuality: e.target
                                .value as MusicSettingsConfig['streamingQuality'],
                            })
                          }
                          className={selectClass}
                        >
                          <option value="lossless">{isJa ? 'ロスレス (FLAC)' : 'Lossless (FLAC)'}</option>
                          <option value="320">320 kbps</option>
                          <option value="192">192 kbps</option>
                          <option value="128">128 kbps</option>
                        </select>
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'キュー終了後に自動再生' : 'Keep playing when the queue ends'}
                      description={
                        isJa
                          ? '最後の曲が終わったら同じ歌手・雰囲気の曲を続けて再生します'
                          : 'Autoplay similar songs and same-artist tracks after the queue ends'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.autoPlayWhenQueueEnds}
                          onChange={(v) => onUpdatePrefs({ autoPlayWhenQueueEnds: v })}
                          ariaLabel="Autoplay when queue ends"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'クロスフェード' : 'Crossfade'}
                      description={
                        isJa
                          ? '曲の終わりと次の曲の始まりを滑らかに重ねます'
                          : 'Smoothly blend the end of a track into the next'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.crossfadeEnabled}
                          onChange={(v) => {
                            onUpdatePrefs({ crossfadeEnabled: v });
                            globalAudio.setDjFadeConfig({
                              enabled: v,
                              fadeInSec: v ? prefs.crossfadeSec : 0,
                            });
                          }}
                          ariaLabel="Crossfade"
                          isDark={isDark}
                        />
                      }
                    />
                    {prefs.crossfadeEnabled && (
                      <SettingsRow
                        label={isJa ? 'クロスフェードの長さ' : 'Crossfade Duration'}
                        isDark={isDark}
                        right={
                          <div className="flex items-center gap-2.5" data-no-swipe>
                            <input
                              type="range"
                              min={1}
                              max={12}
                              step={1}
                              value={prefs.crossfadeSec}
                              onChange={(e) => {
                                const sec = Number(e.target.value);
                                onUpdatePrefs({ crossfadeSec: sec });
                                globalAudio.setDjFadeConfig({ fadeInSec: sec });
                              }}
                              className="mono-settings-slider w-28 sm:w-40"
                            />
                            <span className="w-10 text-right text-[13px] font-mono tabular-nums opacity-80">
                              {prefs.crossfadeSec}s
                            </span>
                          </div>
                        }
                      />
                    )}
                    <SettingsRow
                      label={isJa ? 'オートミックス' : 'Automix'}
                      description={
                        isJa
                          ? 'BPMと雰囲気を考慮してスムーズな繋ぎを優先します'
                          : 'Smooth DJ-style transitions between compatible tracks'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.automix}
                          onChange={(v) => onUpdatePrefs({ automix: v })}
                          ariaLabel="Automix"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? '無音部分を除去' : 'Skip Silence'}
                      description={
                        isJa
                          ? 'トラック冒頭・末尾の無音区間を短縮します'
                          : 'Trim quiet gaps between songs'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.skipSilence}
                          onChange={(v) => {
                            onUpdatePrefs({ skipSilence: v });
                            globalAudio.setAudioDspPreferences({ skipSilence: v });
                          }}
                          ariaLabel="Skip Silence"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? '再生速度' : 'Playback Speed'}
                      description={
                        isJa
                          ? '0.50x〜2.00x の範囲で即時変更できます'
                          : 'Adjust playback tempo (0.50x to 2.00x)'
                      }
                      isDark={isDark}
                      right={
                        <div className="flex items-center gap-2.5" data-no-swipe>
                          <input
                            type="range"
                            min={0.5}
                            max={2}
                            step={0.05}
                            value={prefs.playbackSpeed}
                            onChange={(e) => {
                              const spd = Number(e.target.value);
                              onUpdatePrefs({ playbackSpeed: spd });
                              globalAudio.setPlaybackRate(spd);
                            }}
                            className="mono-settings-slider w-24 sm:w-36"
                          />
                          <span className="w-12 text-right text-[13px] font-mono tabular-nums opacity-80">
                            {prefs.playbackSpeed.toFixed(2)}x
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              onUpdatePrefs({ playbackSpeed: 1 });
                              globalAudio.setPlaybackRate(1);
                            }}
                            title={isJa ? '標準速度へ戻す' : 'Reset speed'}
                            className={`p-1.5 rounded-lg transition cursor-pointer ${
                              isDark ? 'hover:bg-white/10' : 'hover:bg-slate-900/10'
                            }`}
                          >
                            <RotateCcw size={14} />
                          </button>
                        </div>
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'ピッチを維持' : 'Preserve Pitch'}
                      description={
                        isJa
                          ? '再生速度を変更しても音程（キー）を保ちます'
                          : 'Keep vocal and instrument pitch natural when changing speed'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.preservePitch}
                          onChange={(v) => {
                            onUpdatePrefs({ preservePitch: v });
                            globalAudio.setPreservesPitch(v);
                          }}
                          ariaLabel="Preserve Pitch"
                          isDark={isDark}
                        />
                      }
                    />
                  </SettingsSection>

                  {/* 音量 */}
                  <SettingsSection
                    title={isJa ? '音量' : 'Volume'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? 'ReplayGainモード' : 'ReplayGain Mode'}
                      isDark={isDark}
                      right={
                        <select
                          value={prefs.replayGainMode}
                          onChange={(e) => {
                            const mode = e.target.value as MusicPreferences['replayGainMode'];
                            onUpdatePrefs({ replayGainMode: mode });
                            globalAudio.setAudioDspPreferences({ replayGainMode: mode });
                          }}
                          className={selectClass}
                        >
                          <option value="off">{isJa ? 'オフ' : 'Off'}</option>
                          <option value="track">{isJa ? '曲' : 'Track'}</option>
                          <option value="album">{isJa ? 'アルバム' : 'Album'}</option>
                        </select>
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'ReplayGainプリアンプ' : 'ReplayGain Preamp'}
                      isDark={isDark}
                      right={
                        <div className="flex items-center gap-2.5" data-no-swipe>
                          <input
                            type="range"
                            min={-12}
                            max={12}
                            step={0.5}
                            value={prefs.replayGainPreampDb}
                            onChange={(e) => {
                              const db = Number(e.target.value);
                              onUpdatePrefs({ replayGainPreampDb: db });
                              globalAudio.setAudioDspPreferences({ replayGainPreampDb: db });
                            }}
                            className="mono-settings-slider w-24 sm:w-36"
                          />
                          <span className="w-14 text-right text-[13px] font-mono tabular-nums opacity-80">
                            {prefs.replayGainPreampDb > 0
                              ? `+${prefs.replayGainPreampDb.toFixed(1)}`
                              : prefs.replayGainPreampDb.toFixed(1)}
                            dB
                          </span>
                        </div>
                      }
                    />
                    <SettingsRow
                      label={isJa ? '指数カーブ音量' : 'Exponential Volume Curve'}
                      description={
                        isJa
                          ? '小音量域を人間の聴覚に近い滑らかな変化にします'
                          : 'Perceptually smoother quiet-volume scaling'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.exponentialVolume}
                          onChange={(v) => {
                            onUpdatePrefs({ exponentialVolume: v });
                            globalAudio.setAudioDspPreferences({ exponentialVolume: v });
                          }}
                          ariaLabel="Exponential Volume"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'ミュート時に一時停止' : 'Pause on Mute'}
                      description={
                        isJa
                          ? '消音または音量0にしたときに自動で一時停止します'
                          : 'Automatically pause playback when muted or volume reaches zero'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.pauseOnMute}
                          onChange={(v) => {
                            onUpdatePrefs({ pauseOnMute: v });
                            globalAudio.setAudioDspPreferences({ pauseOnMute: v });
                          }}
                          ariaLabel="Pause on Mute"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'モノラルオーディオ' : 'Mono Audio'}
                      description={
                        isJa
                          ? '左右チャンネルを統合してモノラル出力します'
                          : 'Combine left and right channels into mono output'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.monoAudio}
                          onChange={(v) => {
                            onUpdatePrefs({ monoAudio: v });
                            globalAudio.setAudioDspPreferences({ monoAudio: v });
                          }}
                          ariaLabel="Mono Audio"
                          isDark={isDark}
                        />
                      }
                    />
                  </SettingsSection>

                  {/* 空間オーディオ */}
                  <SettingsSection
                    title={isJa ? '空間オーディオ' : 'Spatial Audio'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? 'バイノーラル / 空間DSP' : 'Binaural / Spatial DSP'}
                      description={
                        isJa
                          ? 'Glassium 3DオーディオのHRTFレンダリング、ステレオのクロスフィードを有効化'
                          : '3D HRTF rendering and stereo crossfeed via Glassium DSP'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={audioState.dolbyAtmosEnabled}
                          onChange={(v) => {
                            globalAudio.setDolbyAtmos(v, 'binaural');
                            onUpdateMusicSettings({
                              dolbyAtmosEnabled: v,
                              dolbyAtmosPreset: 'binaural',
                            });
                          }}
                          ariaLabel="Spatial Audio DSP"
                          isDark={isDark}
                        />
                      }
                    />
                  </SettingsSection>

                  {/* イコライザー (EQスタジオ + アニメーション付きグラデーションAIEQ) */}
                  <SettingsSection
                    title={isJa ? 'イコライザー' : 'Equalizer'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label="EQスタジオ"
                      description={
                        isJa
                          ? 'グラフィック、パラメトリック、AIEQ、スピーカーのルーム補正'
                          : 'Graphic, parametric, AIEQ, and speaker room calibration'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={audioState.eqEnabled}
                          onChange={(v) => globalAudio.setEqualizer({ enabled: v })}
                          ariaLabel="EQ Studio"
                          isDark={isDark}
                        />
                      }
                    />

                    <div className="p-4 sm:p-5 space-y-4">
                      {/* 4 Mode Buttons + ? Help */}
                      <div className="flex flex-wrap items-center gap-2">
                        {(
                          [
                            { id: 'graphic', labelJa: '従来型EQ', labelEn: 'Graphic EQ' },
                            { id: 'parametric', labelJa: 'パラメトリックEQ', labelEn: 'Parametric EQ' },
                            { id: 'aieq', labelJa: 'AIEQ', labelEn: 'AIEQ' },
                            { id: 'speaker', labelJa: 'スピーカーEQ', labelEn: 'Speaker EQ' },
                          ] as const
                        ).map((m) => {
                          const active = prefs.eqStudioMode === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => onUpdatePrefs({ eqStudioMode: m.id })}
                              className={`px-4 py-2 rounded-full text-[13px] font-semibold transition cursor-pointer whitespace-nowrap ${
                                active
                                  ? isDark
                                    ? 'bg-white text-zinc-950'
                                    : 'bg-slate-900 text-white'
                                  : isDark
                                  ? 'bg-white/[0.06] text-white/75 hover:bg-white/[0.12]'
                                  : 'bg-slate-900/[0.06] text-slate-700 hover:bg-slate-900/[0.12]'
                              }`}
                            >
                              {isJa ? m.labelJa : m.labelEn}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => setEqHelpOpen((v) => !v)}
                          title={isJa ? 'EQスタジオのヘルプ' : 'EQ Studio Help'}
                          aria-label={isJa ? 'EQスタジオのヘルプ' : 'EQ Studio Help'}
                          className={`w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer ${
                            isDark ? 'text-white/60 hover:bg-white/10' : 'text-slate-600 hover:bg-slate-900/10'
                          }`}
                        >
                          <HelpCircle size={17} />
                        </button>
                      </div>

                      {eqHelpOpen && (
                        <div
                          className={`rounded-xl px-3.5 py-2.5 text-[12px] leading-relaxed border ${
                            isDark
                              ? 'bg-white/[0.04] border-white/[0.10] text-white/70'
                              : 'bg-slate-900/[0.04] border-slate-900/[0.10] text-slate-600'
                          }`}
                        >
                          {isJa
                            ? 'AIEQモードではお使いのヘッドホンやスピーカーを選び、グラデーションの「AIEQを実行」を押すことでGlassium AI音響解析が10バンドEQとプリアンプを自動最適化します。'
                            : 'Select your headphone or speaker in AIEQ mode and click the gradient AIEQ button to optimize the 10-band curve and preamp automatically.'}
                        </div>
                      )}

                      {/* GRAPHIC / PARAMETRIC EQ */}
                      {(prefs.eqStudioMode === 'graphic' ||
                        prefs.eqStudioMode === 'parametric') && (
                        <div className="space-y-4" data-no-swipe>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {BUILTIN_EQ_PRESETS.slice(0, 8).map((preset) => {
                              const active =
                                (audioState.eqPresetName || '').toLowerCase() ===
                                preset.name.toLowerCase();
                              return (
                                <button
                                  key={preset.id}
                                  type="button"
                                  onClick={() =>
                                    globalAudio.setEqualizer({
                                      enabled: true,
                                      bands: [...preset.bands],
                                      preampDb: preset.preampDb,
                                      presetName: preset.name,
                                    })
                                  }
                                  className={`px-3 py-1.5 rounded-lg text-[12px] font-medium transition cursor-pointer ${
                                    active
                                      ? isDark
                                        ? 'bg-white text-zinc-950'
                                        : 'bg-slate-900 text-white'
                                      : isDark
                                      ? 'bg-white/[0.06] text-white/75 hover:bg-white/[0.12]'
                                      : 'bg-slate-900/[0.06] text-slate-700 hover:bg-slate-900/[0.12]'
                                  }`}
                                >
                                  {isJa ? preset.nameJa || preset.name : preset.name}
                                </button>
                              );
                            })}
                          </div>

                          <div className="grid grid-cols-5 sm:grid-cols-10 gap-2 pt-1">
                            {EQ_BAND_LABELS.map((freq, idx) => {
                              const val = audioState.eqBands?.[idx] ?? 0;
                              return (
                                <div
                                  key={freq}
                                  className="flex flex-col items-center gap-2"
                                >
                                  <span className="text-[11px] font-mono tabular-nums opacity-75">
                                    {val > 0 ? `+${val.toFixed(1)}` : val.toFixed(1)}
                                  </span>
                                  <input
                                    type="range"
                                    min={-12}
                                    max={12}
                                    step={0.5}
                                    value={val}
                                    onChange={(e) => {
                                      const next = [...(audioState.eqBands || Array(10).fill(0))];
                                      next[idx] = Number(e.target.value);
                                      globalAudio.setEqualizer({
                                        enabled: true,
                                        bands: next,
                                        presetName: 'Custom EQ',
                                      });
                                    }}
                                    className="mono-settings-slider w-14 sm:w-full"
                                    aria-label={freq}
                                  />
                                  <span className="text-[11px] font-mono opacity-55">
                                    {freq}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* AIEQ (Matches screenshot + Animated Gradient Button!) */}
                      {prefs.eqStudioMode === 'aieq' && (
                        <div className="space-y-4">
                          {/* Search & Type Filter */}
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="relative flex-1 min-w-[210px]">
                              <Search
                                size={15}
                                className="absolute left-3 top-1/2 -translate-y-1/2 opacity-45"
                              />
                              <input
                                type="text"
                                value={aieqQuery}
                                onChange={(e) => setAieqQuery(e.target.value)}
                                placeholder={
                                  isJa
                                    ? 'ヘッドホン・スピーカーを検索'
                                    : 'Search headphones & speakers'
                                }
                                className={`${inputClass} w-full pl-9`}
                              />
                            </div>
                            <select
                              value={aieqTypeFilter}
                              onChange={(e) =>
                                setAieqTypeFilter(
                                  e.target.value as 'all' | 'over-ear' | 'in-ear' | 'speaker'
                                )
                              }
                              className={selectClass}
                            >
                              <option value="all">{isJa ? 'すべてのタイプ' : 'All types'}</option>
                              <option value="over-ear">{isJa ? 'オーバーイヤー' : 'Over-ear'}</option>
                              <option value="in-ear">{isJa ? 'インイヤー' : 'In-ear'}</option>
                              <option value="speaker">{isJa ? 'スピーカー' : 'Speakers'}</option>
                            </select>
                          </div>

                          {/* Device List */}
                          <div
                            className={`max-h-56 overflow-y-auto rounded-xl border divide-y ${
                              isDark
                                ? 'border-white/[0.08] divide-white/[0.06] bg-black/25'
                                : 'border-slate-900/[0.10] divide-slate-900/[0.06] bg-slate-900/[0.02]'
                            }`}
                          >
                            {filteredAieqDevices.map((dev) => {
                              const selected = dev.id === selectedDeviceId;
                              return (
                                <button
                                  key={dev.id}
                                  type="button"
                                  onClick={() => setSelectedDeviceId(dev.id)}
                                  className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left text-[13.5px] transition cursor-pointer ${
                                    selected
                                      ? isDark
                                        ? 'bg-white/[0.12] text-white font-semibold'
                                        : 'bg-slate-900/[0.10] text-slate-950 font-semibold'
                                      : isDark
                                      ? 'text-white/80 hover:bg-white/[0.06]'
                                      : 'text-slate-700 hover:bg-slate-900/[0.05]'
                                  }`}
                                >
                                  <span className="truncate flex items-center gap-2">
                                    {selected && <Check size={14} className="shrink-0" />}
                                    <span>{dev.name}</span>
                                  </span>
                                  <span
                                    className={`text-[12px] shrink-0 ${
                                      isDark ? 'text-white/45' : 'text-slate-500'
                                    }`}
                                  >
                                    {isJa ? dev.typeLabelJa : dev.typeLabelEn}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          {/* Target / Filter Bands / Max Hz / Sample Rate */}
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            <label className="space-y-1.5 text-[12px]">
                              <span className="opacity-65 block">{isJa ? 'ターゲット' : 'Target'}</span>
                              <select
                                value={aieqTarget}
                                onChange={(e) => setAieqTarget(e.target.value)}
                                className={`${selectClass} w-full min-w-0`}
                              >
                                <option value="Harman Over-Ear 2018">Harman Over-Ear 2018</option>
                                <option value="Harman In-Ear 2019">Harman In-Ear 2019</option>
                                <option value="Deep Bass Curve">Deep Bass</option>
                                <option value="Vocal Clarity">Vocal Clarity</option>
                                <option value="Flat Monitor">Flat Monitor</option>
                              </select>
                            </label>
                            <label className="space-y-1.5 text-[12px]">
                              <span className="opacity-65 block">
                                {isJa ? 'フィルターバンド数' : 'Filter Bands'}
                              </span>
                              <select
                                value={aieqBandsCount}
                                onChange={(e) => setAieqBandsCount(e.target.value)}
                                className={`${selectClass} w-full min-w-0`}
                              >
                                <option value="5">5</option>
                                <option value="10">10</option>
                                <option value="15">15</option>
                              </select>
                            </label>
                            <label className="space-y-1.5 text-[12px]">
                              <span className="opacity-65 block">{isJa ? '最大Hz' : 'Max Hz'}</span>
                              <select
                                value={aieqMaxHz}
                                onChange={(e) => setAieqMaxHz(e.target.value)}
                                className={`${selectClass} w-full min-w-0`}
                              >
                                <option value="12k">12k</option>
                                <option value="16k">16k</option>
                                <option value="20k">20k</option>
                              </select>
                            </label>
                            <label className="space-y-1.5 text-[12px]">
                              <span className="opacity-65 block">
                                {isJa ? 'サンプルレート' : 'Sample Rate'}
                              </span>
                              <select
                                value={aieqSampleRate}
                                onChange={(e) => setAieqSampleRate(e.target.value)}
                                className={`${selectClass} w-full min-w-0`}
                              >
                                <option value="44.1k">44.1k</option>
                                <option value="48k">48k</option>
                                <option value="96k">96k</option>
                              </select>
                            </label>
                          </div>

                          {/* Animated Gradient AIEQ Button + Auto Preamp */}
                          <div className="flex flex-wrap items-center gap-4 pt-1">
                            <button
                              type="button"
                              onClick={handleRunAieq}
                              disabled={isApplyingAieq}
                              className={`aieq-gradient-btn px-5 py-2.5 rounded-xl text-[13.5px] font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap disabled:cursor-wait ${
                                isApplyingAieq ? 'is-applying' : ''
                              }`}
                            >
                              {isApplyingAieq ? (
                                <Loader2 size={16} className="animate-spin" />
                              ) : (
                                <Sparkles size={16} />
                              )}
                              <span>
                                {isApplyingAieq
                                  ? isJa
                                    ? 'AIEQを適用中...'
                                    : 'Applying AIEQ...'
                                  : isJa
                                  ? 'AIEQを実行'
                                  : 'Run AIEQ'}
                              </span>
                            </button>

                            <div className="flex items-center gap-2.5">
                              <ToggleSwitch
                                checked={prefs.aieqAutoPreamp}
                                onChange={(v) => onUpdatePrefs({ aieqAutoPreamp: v })}
                                ariaLabel="Auto Preamp"
                                isDark={isDark}
                              />
                              <span className="text-[13px] font-medium">
                                {isJa ? '自動プリアンプ' : 'Auto Preamp'}
                              </span>
                            </div>
                          </div>

                          {aieqLastResult && (
                            <p
                              className={`text-[12px] leading-relaxed px-3.5 py-2.5 rounded-xl border ${
                                isDark
                                  ? 'bg-white/[0.04] border-white/[0.09] text-white/75'
                                  : 'bg-slate-900/[0.03] border-slate-900/[0.10] text-slate-700'
                              }`}
                            >
                              {aieqLastResult.analysis}
                            </p>
                          )}

                          {/* Save Profile Input Row */}
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={aieqProfileName}
                              onChange={(e) => setAieqProfileName(e.target.value)}
                              placeholder={
                                isJa
                                  ? 'プロファイルを保存するにはAIEQを実行してください'
                                  : 'Run AIEQ to save this profile'
                              }
                              className={`${inputClass} flex-1 min-w-[220px]`}
                            />
                            <button
                              type="button"
                              disabled={!aieqLastResult || !aieqProfileName.trim()}
                              onClick={handleSaveAieqProfile}
                              className={`${actionBtnClass} inline-flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed`}
                            >
                              <Save size={14} />
                              <span>{isJa ? 'プロファイルを保存' : 'Save Profile'}</span>
                            </button>
                          </div>

                          {prefs.savedAieqProfiles.length > 0 && (
                            <div className="space-y-1.5 pt-2">
                              <div className="text-[11px] font-medium opacity-55">
                                {isJa ? '保存済みプロファイル' : 'Saved Profiles'}
                              </div>
                              <div className="space-y-1">
                                {prefs.savedAieqProfiles.map((prof) => (
                                  <div
                                    key={prof.id}
                                    className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-[12.5px] ${
                                      isDark
                                        ? 'border-white/[0.08] bg-white/[0.03]'
                                        : 'border-slate-900/[0.10] bg-slate-900/[0.02]'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        globalAudio.setEqualizer({
                                          enabled: true,
                                          bands: [...prof.bands],
                                          preampDb: prof.preampDb,
                                          presetName: `AIEQ: ${prof.name}`,
                                        });
                                        onStatusToast(
                                          isJa
                                            ? `「${prof.name}」を適用しました`
                                            : `Applied "${prof.name}"`
                                        );
                                      }}
                                      className="flex-1 text-left truncate hover:underline cursor-pointer"
                                    >
                                      {prof.name} · {prof.target}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onUpdatePrefs({
                                          savedAieqProfiles: prefs.savedAieqProfiles.filter(
                                            (p) => p.id !== prof.id
                                          ),
                                        })
                                      }
                                      className="p-1 opacity-55 hover:opacity-100 cursor-pointer"
                                      aria-label={isJa ? '削除' : 'Delete'}
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* SPEAKER EQ */}
                      {prefs.eqStudioMode === 'speaker' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {SPEAKER_HARDWARE_PRESETS.map((spk) => {
                            const active =
                              (audioState.eqSpeakerModel || '').toLowerCase() ===
                              spk.label.toLowerCase();
                            return (
                              <button
                                key={spk.label}
                                type="button"
                                onClick={() => {
                                  globalAudio.setEqualizer({
                                    enabled: true,
                                    bands: [...spk.bands],
                                    preampDb: spk.preampDb,
                                    presetName: `Speaker: ${spk.label}`,
                                    speakerModel: spk.label,
                                    aiAnalysis: isJa ? spk.analysis : spk.analysisEn,
                                  });
                                  onStatusToast(
                                    isJa
                                      ? `スピーカー補正「${spk.label}」を適用しました`
                                      : `Applied speaker EQ for ${spk.label}`
                                  );
                                }}
                                className={`p-3.5 rounded-xl border text-left transition cursor-pointer space-y-1 ${
                                  active
                                    ? isDark
                                      ? 'border-white bg-white/[0.12]'
                                      : 'border-slate-900 bg-slate-900/[0.10]'
                                    : isDark
                                    ? 'border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.06]'
                                    : 'border-slate-900/[0.10] bg-slate-900/[0.02] hover:bg-slate-900/[0.05]'
                                }`}
                              >
                                <div className="text-[13px] font-semibold">{spk.label}</div>
                                <div className="text-[11px] opacity-55 line-clamp-2">
                                  {isJa ? spk.category : spk.categoryEn}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </SettingsSection>
                </>
              )}

              {/* ============================================================
                  TAB 4: Scrobble (Glassium視聴ログ・嗜好学習へ統合)
                 ============================================================ */}
              {activeTab === 'scrobble' && (
                <>
                  <SettingsSection
                    title={isJa ? 'Scrobble・視聴ログ設定' : 'Scrobble & Listening Log'}
                    subtitle={
                      isJa
                        ? '外部APIキーを使わず、Glassium独自のローカル視聴ログ・嗜好学習エンジンと統合して動作します'
                        : 'Integrated directly with Glassium local listening log and taste personalization'
                    }
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? 'Scrobbleのしきい値' : 'Scrobble Threshold'}
                      description={
                        isJa
                          ? '曲の何%を再生したら視聴履歴・嗜好学習に確定記録するかを設定します'
                          : 'Percentage of a track required to log a completed play'
                      }
                      isDark={isDark}
                      right={
                        <div className="flex items-center gap-2.5" data-no-swipe>
                          <input
                            type="range"
                            min={10}
                            max={100}
                            step={5}
                            value={prefs.scrobbleThresholdPercent}
                            onChange={(e) =>
                              onUpdatePrefs({ scrobbleThresholdPercent: Number(e.target.value) })
                            }
                            className="mono-settings-slider w-28 sm:w-40"
                          />
                          <span className="w-11 text-right text-[13px] font-mono tabular-nums opacity-85">
                            {prefs.scrobbleThresholdPercent}%
                          </span>
                        </div>
                      }
                    />
                    <SettingsRow
                      label={isJa ? '再生履歴を自動記録' : 'Auto-Record Listening History'}
                      description={
                        isJa
                          ? 'オフにすると「最近再生」および月間TOPに新しい再生が追加されなくなります'
                          : 'Automatically log played songs to Recent History and Monthly Top'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.recordHistoryEnabled}
                          onChange={(v) => onUpdatePrefs({ recordHistoryEnabled: v })}
                          ariaLabel="Auto-Record History"
                          isDark={isDark}
                        />
                      }
                    />
                  </SettingsSection>

                  <SettingsSection
                    title={isJa ? 'Glassium 嗜好学習・クラウド同期' : 'Glassium Taste Engine'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? '嗜好によるおすすめ・検索順位最適化' : 'Taste-Aware Ranking'}
                      description={
                        isJa
                          ? 'よく聴く歌手・雰囲気・コラボ傾向をホームミックスと検索順位へ反映します'
                          : 'Personalize blended home mix and search tie-breaking locally'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={musicSettings.tasteRerankEnabled}
                          onChange={(v) =>
                            onUpdateMusicSettings({ tasteRerankEnabled: v })
                          }
                          ariaLabel="Taste Ranking"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? '嗜好設定のアカウント同期（任意）' : 'Sync Taste Setting (Opt-in)'}
                      description={
                        isJa
                          ? '既定は端末ローカル保存のみ。クラウドには設定フラグのみ同期します'
                          : 'Local-only by default; syncs opt-in preference flag only'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={musicSettings.tasteCloudSyncOptIn}
                          disabled={!isCloudSignedIn}
                          onChange={(v) =>
                            onUpdateMusicSettings({ tasteCloudSyncOptIn: v })
                          }
                          ariaLabel="Sync Taste Settings"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? '学習済みシグナル' : 'Learned Signals'}
                      description={
                        tasteProfile.topArtists.length > 0
                          ? `${isJa ? 'よく聴く歌手: ' : 'Top artists: '}${tasteProfile.topArtists
                              .slice(0, 4)
                              .map((a) => a.name)
                              .join(' · ')}`
                          : isJa
                          ? '再生を続けるとおすすめの精度が高まります'
                          : 'Keep listening to improve personalized recommendations'
                      }
                      isDark={isDark}
                      right={
                        <div className="flex items-center gap-3">
                          <span className="text-[13px] font-mono tabular-nums opacity-75">
                            {tasteProfile.totalSignals} {isJa ? '件' : 'signals'}
                          </span>
                          {!confirmTasteReset ? (
                            <button
                              type="button"
                              onClick={() => setConfirmTasteReset(true)}
                              className={actionBtnClass}
                            >
                              {isJa ? '学習をリセット' : 'Reset'}
                            </button>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setConfirmTasteReset(false)}
                                className={actionBtnClass}
                              >
                                {isJa ? '取消' : 'Cancel'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onResetTasteProfile();
                                  setConfirmTasteReset(false);
                                }}
                                className="rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-300 px-3 py-2 text-[12px] font-semibold cursor-pointer"
                              >
                                {isJa ? '実行' : 'Confirm'}
                              </button>
                            </div>
                          )}
                        </div>
                      }
                    />
                  </SettingsSection>
                </>
              )}

              {/* ============================================================
                  TAB 5: ダウンロード (DOWNLOADS)
                 ============================================================ */}
              {activeTab === 'downloads' && (
                <>
                  <SettingsSection
                    title={isJa ? '音質' : 'Quality'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? 'ダウンロード音質' : 'Download Quality'}
                      description={
                        isJa
                          ? '曲をダウンロードするときの音質'
                          : 'Preferred audio quality for downloads'
                      }
                      isDark={isDark}
                      right={
                        <select
                          value={musicSettings.downloadQuality}
                          onChange={(e) =>
                            onUpdateMusicSettings({
                              downloadQuality: e.target
                                .value as MusicSettingsConfig['downloadQuality'],
                            })
                          }
                          className={selectClass}
                        >
                          <option value="flac">{isJa ? 'ロスレス (FLAC)' : 'Lossless (FLAC)'}</option>
                          <option value="320">320 kbps</option>
                          <option value="192">192 kbps</option>
                          <option value="128">128 kbps</option>
                        </select>
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'ロスレスのコンテナ' : 'Lossless Container'}
                      description={
                        isJa
                          ? 'ロスレスでダウンロードするときのコンテナ形式'
                          : 'Container format for lossless tracks'
                      }
                      isDark={isDark}
                      right={
                        <select
                          value={prefs.losslessContainer}
                          onChange={(e) =>
                            onUpdatePrefs({
                              losslessContainer: e.target.value as MusicPreferences['losslessContainer'],
                            })
                          }
                          className={selectClass}
                        >
                          <option value="FLAC">FLAC</option>
                          <option value="ALAC">ALAC</option>
                          <option value="WAV">WAV</option>
                          <option value="M4A">M4A</option>
                        </select>
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'カバーアートのサイズ' : 'Cover Art Size'}
                      description={
                        isJa
                          ? 'ダウンロード・埋め込みするカバーアートのサイズ'
                          : 'Resolution in pixels for embedded artwork'
                      }
                      isDark={isDark}
                      right={
                        <input
                          type="number"
                          min={256}
                          max={3000}
                          step={64}
                          value={prefs.coverArtSize}
                          onChange={(e) =>
                            onUpdatePrefs({
                              coverArtSize: Math.max(256, Math.min(3000, Number(e.target.value) || 1280)),
                            })
                          }
                          className={`${inputClass} w-28 font-mono tabular-nums text-right`}
                        />
                      }
                    />
                  </SettingsSection>

                  <SettingsSection
                    title={isJa ? 'フォルダ' : 'Folders'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? 'ダウンロードフォルダ' : 'Download Folder'}
                      description={
                        prefs.downloadFolderLabel
                          ? `${isJa ? '選択済み: ' : 'Selected: '}${prefs.downloadFolderLabel}`
                          : isJa
                          ? 'ダウンロードの保存先はブラウザが決めます'
                          : 'Browser controls default save location'
                      }
                      isDark={isDark}
                      right={
                        <button
                          type="button"
                          onClick={() => handlePickFolderLabel('download')}
                          className={`${actionBtnClass} inline-flex items-center gap-1.5`}
                        >
                          <FolderOpen size={14} />
                          <span>{isJa ? 'フォルダを選択' : 'Choose Folder'}</span>
                        </button>
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'ローカルメディアフォルダ' : 'Local Media Folder'}
                      description={
                        isJa
                          ? 'Glassium ライブラリの「ローカルファイル」タブを開いて音声を追加・ドラッグ&ドロップ再生できます'
                          : 'Open Local Files library tab to add and drag-drop your audio files'
                      }
                      isDark={isDark}
                      right={
                        <button
                          type="button"
                          onClick={() => handlePickFolderLabel('local')}
                          className={`${actionBtnClass} inline-flex items-center gap-1.5`}
                        >
                          <FolderOpen size={14} />
                          <span>{isJa ? 'ローカルを開く' : 'Open Local Files'}</span>
                        </button>
                      }
                    />
                  </SettingsSection>

                  <SettingsSection
                    title={isJa ? '一括ダウンロード' : 'Batch Downloads'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? '一括ダウンロードの方法' : 'Batch Download Mode'}
                      isDark={isDark}
                      right={
                        <select
                          value={prefs.batchDownloadMode}
                          onChange={(e) =>
                            onUpdatePrefs({
                              batchDownloadMode: e.target.value as 'zip' | 'individual',
                            })
                          }
                          className={selectClass}
                        >
                          <option value="zip">{isJa ? 'ZIPアーカイブ' : 'ZIP Archive'}</option>
                          <option value="individual">{isJa ? '個別ファイル' : 'Individual Files'}</option>
                        </select>
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'ZIPをBlobとして強制作成' : 'Force ZIP as Blob'}
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.forceZipBlob}
                          onChange={(v) => onUpdatePrefs({ forceZipBlob: v })}
                          ariaLabel="Force ZIP Blob"
                          isDark={isDark}
                        />
                      }
                    />
                  </SettingsSection>

                  <SettingsSection
                    title={isJa ? 'ファイル名' : 'Filenames'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? 'ファイル名のテンプレート' : 'Filename Template'}
                      isDark={isDark}
                      right={
                        <input
                          type="text"
                          value={prefs.filenameTemplate}
                          onChange={(e) => onUpdatePrefs({ filenameTemplate: e.target.value })}
                          className={`${inputClass} w-52 sm:w-72 font-mono text-[12px]`}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'フォルダのテンプレート' : 'Folder Template'}
                      isDark={isDark}
                      right={
                        <input
                          type="text"
                          value={prefs.folderTemplate}
                          onChange={(e) => onUpdatePrefs({ folderTemplate: e.target.value })}
                          className={`${inputClass} w-52 sm:w-72 font-mono text-[12px]`}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'ディスクを分ける' : 'Split Discs'}
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.splitDiscs}
                          onChange={(v) => onUpdatePrefs({ splitDiscs: v })}
                          ariaLabel="Split Discs"
                          isDark={isDark}
                        />
                      }
                    />
                  </SettingsSection>

                  <SettingsSection
                    title={isJa ? 'メタデータと追加ファイル' : 'Metadata & Extra Files'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? 'アーティストを個別に書き込む' : 'Split Artist Tags'}
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.splitArtists}
                          onChange={(v) => onUpdatePrefs({ splitArtists: v })}
                          ariaLabel="Split Artists"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? '歌詞をダウンロード (.lrc)' : 'Download Lyrics (.lrc)'}
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.downloadLyricsLrc}
                          onChange={(v) => onUpdatePrefs({ downloadLyricsLrc: v })}
                          ariaLabel="Download Lyrics"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'カバーファイルを含める (cover.jpg)' : 'Include Cover File'}
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.includeCoverFile}
                          onChange={(v) => onUpdatePrefs({ includeCoverFile: v })}
                          ariaLabel="Include Cover File"
                          isDark={isDark}
                        />
                      }
                    />
                  </SettingsSection>

                  <SettingsSection
                    title={isJa ? 'プレイリストファイル' : 'Playlist Files'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    {(
                      [
                        ['generateM3u', isJa ? 'M3Uを生成' : 'Generate M3U'],
                        ['generateM3u8', isJa ? 'M3U8を生成' : 'Generate M3U8'],
                        ['generateCue', isJa ? 'CUEを生成' : 'Generate CUE'],
                        ['generateNfo', isJa ? 'NFOを生成' : 'Generate NFO'],
                        ['generateJson', isJa ? 'JSONを生成' : 'Generate JSON'],
                        ['relativePaths', isJa ? '相対パスを使用' : 'Use Relative Paths'],
                      ] as const
                    ).map(([key, label]) => (
                      <SettingsRow
                        key={key}
                        label={label}
                        isDark={isDark}
                        right={
                          <ToggleSwitch
                            checked={prefs[key]}
                            onChange={(v) => onUpdatePrefs({ [key]: v })}
                            ariaLabel={label}
                            isDark={isDark}
                          />
                        }
                      />
                    ))}
                  </SettingsSection>
                </>
              )}

              {/* ============================================================
                  TAB 6: システム (SYSTEM)
                 ============================================================ */}
              {activeTab === 'system' && (
                <>
                  {/* アカウント（Glassium Firebase Auth/Sync） */}
                  <SettingsSection
                    title={isJa ? 'アカウント' : 'Account'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={userName || 'Glassium User'}
                      description={
                        isCloudSignedIn
                          ? `${userEmail || 'Firebase Account'} · ${
                              isJa ? 'クラウド同期接続済み' : 'Cloud Sync Connected'
                            }`
                          : isJa
                          ? 'ローカルモード（OS設定からサインインするとクラウド同期が使えます）'
                          : 'Local mode (sign in via OS Settings to enable cloud sync)'
                      }
                      isDark={isDark}
                      right={
                        <span
                          className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${
                            isCloudSignedIn
                              ? 'text-emerald-400'
                              : isDark
                              ? 'text-white/50'
                              : 'text-slate-500'
                          }`}
                        >
                          <Cloud size={15} />
                          <span>
                            {isCloudSignedIn
                              ? isJa
                                ? '同期可能'
                                : 'Synced'
                              : isJa
                              ? 'ローカル'
                              : 'Local'}
                          </span>
                        </span>
                      }
                    />
                  </SettingsSection>

                  {/* 一般 */}
                  <SettingsSection
                    title={isJa ? '一般' : 'General'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? 'キーボードショートカット' : 'Keyboard Shortcuts'}
                      description={
                        isJa
                          ? '再生・検索・歌詞表示・設定移動のキー割り当てを編集します'
                          : 'Customize playback, search, and navigation hotkeys'
                      }
                      isDark={isDark}
                      right={
                        <button
                          type="button"
                          onClick={() => setShortcutsModalOpen(true)}
                          className={actionBtnClass}
                        >
                          {isJa ? 'カスタマイズ' : 'Customize'}
                        </button>
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'アプリの自動アップデート' : 'Auto-Update Check'}
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.autoUpdateCheck}
                          onChange={(v) => onUpdatePrefs({ autoUpdateCheck: v })}
                          ariaLabel="Auto Update"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'ローカル再生アナリティクス' : 'Local Taste Analytics'}
                      description={
                        isJa
                          ? '月間TOP・おすすめ精度向上のための端末内集計（外部送信なし）'
                          : 'On-device stats for Monthly Top and mix personalization'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.localAnalyticsEnabled}
                          onChange={(v) => onUpdatePrefs({ localAnalyticsEnabled: v })}
                          ariaLabel="Local Analytics"
                          isDark={isDark}
                        />
                      }
                    />
                  </SettingsSection>

                  {/* データ */}
                  <SettingsSection
                    title={isJa ? 'データ' : 'Data'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? 'ライブラリのバックアップ' : 'Library Backup'}
                      description={
                        isJa
                          ? 'ライブラリと履歴をJSONでエクスポート・インポートします'
                          : 'Export or import your library and listening history as JSON'
                      }
                      isDark={isDark}
                      right={
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={onExportLibraryJson}
                            className={actionBtnClass}
                          >
                            {isJa ? 'エクスポート' : 'Export'}
                          </button>
                          <label className={actionBtnClass}>
                            <span>{isJa ? 'インポート' : 'Import'}</span>
                            <input
                              type="file"
                              accept=".json,application/json"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) onImportLibraryJson(f, 'merge');
                                e.target.value = '';
                              }}
                            />
                          </label>
                        </div>
                      }
                    />
                    <SettingsRow
                      label={isJa ? '設定のバックアップ' : 'Settings Backup'}
                      description={
                        isJa
                          ? 'すべてのアプリ設定をJSONでエクスポート・インポートします'
                          : 'Export or import all Glassium Music preferences as JSON'
                      }
                      isDark={isDark}
                      right={
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={onExportSettingsJson}
                            className={actionBtnClass}
                          >
                            {isJa ? 'エクスポート' : 'Export'}
                          </button>
                          <label className={actionBtnClass}>
                            <span>{isJa ? 'インポート' : 'Import'}</span>
                            <input
                              type="file"
                              accept=".json,application/json"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) onImportSettingsJson(f);
                                e.target.value = '';
                              }}
                            />
                          </label>
                        </div>
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'キャッシュ' : 'Cache'}
                      description={
                        isJa
                          ? 'APIの応答・一時データを消去します'
                          : 'Clear cached API responses and temporary lyric data'
                      }
                      isDark={isDark}
                      right={
                        <button
                          type="button"
                          onClick={onClearCache}
                          className={actionBtnClass}
                        >
                          {isJa ? 'キャッシュを消去' : 'Clear Cache'}
                        </button>
                      }
                    />
                    <SettingsRow
                      label={isJa ? 'ブロックしたコンテンツ' : 'Blocked Content'}
                      description={
                        isJa
                          ? `おすすめに表示しないアーティスト・アルバム・曲 (${prefs.blockedItems.length})`
                          : `Artists, albums, or tracks hidden from recommendations (${prefs.blockedItems.length})`
                      }
                      isDark={isDark}
                      right={
                        <button
                          type="button"
                          onClick={() => setBlockedModalOpen(true)}
                          className={actionBtnClass}
                        >
                          {isJa ? '管理' : 'Manage'}
                        </button>
                      }
                    />
                    {/* Replaces PocketBase Custom Database with Glassium Tidal Proxy Manager */}
                    <div className="p-4 sm:p-5">
                      <TidalProxyManagerSection
                        isJa={isJa}
                        accentHex={themePalette.accent}
                        musicSettings={musicSettings}
                        onSettingsUpdated={onReplaceMusicSettings}
                        onStatusToast={onStatusToast}
                      />
                    </div>
                  </SettingsSection>

                  {/* デバッグ */}
                  <SettingsSection
                    title={isJa ? 'デバッグ' : 'Debug'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? 'ソースを固定' : 'Pin Source'}
                      isDark={isDark}
                      right={
                        <select
                          value={musicSettings.sourceSite}
                          onChange={(e) =>
                            onUpdateMusicSettings({
                              sourceSite: e.target
                                .value as MusicSettingsConfig['sourceSite'],
                            })
                          }
                          className={selectClass}
                        >
                          <option value="tidal-auto">Glassium Auto (Tidal)</option>
                          <option value="tidal-strict">Tidal Strict Lossless</option>
                          <option value="official-piped">Official Piped</option>
                        </select>
                      }
                    />
                    <SettingsRow
                      label={isJa ? '公式原曲マッチング厳格化' : 'Strict Official Matching'}
                      description={
                        isJa
                          ? '歌ってみた・カバー・Remix等を自動除外します'
                          : 'Exclude covers, live versions, and remixes automatically'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={musicSettings.strictOfficialOnly}
                          onChange={(v) =>
                            onUpdateMusicSettings({ strictOfficialOnly: v })
                          }
                          ariaLabel="Strict Official Matching"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? '未検証ソースの暫定再生（実尺一致）' : 'Provisional Playback'}
                      description={
                        isJa
                          ? '実尺照合（±12秒・プレビュー除外）を通過した音源を暫定再生します'
                          : 'Allow duration-verified unverified streams'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={musicSettings.allowProvisionalPlayback}
                          onChange={(v) =>
                            onUpdateMusicSettings({ allowProvisionalPlayback: v })
                          }
                          ariaLabel="Provisional Playback"
                          isDark={isDark}
                        />
                      }
                    />
                    <SettingsRow
                      label={isJa ? '開発者モード' : 'Developer Mode'}
                      description={
                        isJa
                          ? '再生ソース検証情報・詳細診断ログを有効化します'
                          : 'Enable detailed source diagnostics'
                      }
                      isDark={isDark}
                      right={
                        <ToggleSwitch
                          checked={prefs.developerMode}
                          onChange={(v) => onUpdatePrefs({ developerMode: v })}
                          ariaLabel="Developer Mode"
                          isDark={isDark}
                        />
                      }
                    />
                  </SettingsSection>

                  {/* 危険な操作 */}
                  <SettingsSection
                    title={isJa ? '危険な操作' : 'Danger Zone'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label={isJa ? 'ローカルデータをリセット' : 'Reset Local Data'}
                      description={
                        isJa
                          ? 'すべてのローカルストレージとキャッシュを消去します（クラウド同期のデータは保持されます）'
                          : 'Clear all local storage and cache (cloud synced data is preserved)'
                      }
                      isDark={isDark}
                      right={
                        <button
                          type="button"
                          onClick={() => setConfirmLocalReset(true)}
                          className="rounded-xl border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 px-4 py-2 text-[13px] font-semibold transition cursor-pointer"
                        >
                          {isJa ? 'リセット' : 'Reset'}
                        </button>
                      }
                    />
                  </SettingsSection>

                  {/* 概要 */}
                  <SettingsSection
                    title={isJa ? '概要' : 'About'}
                    cardStyle={cardStyle}
                    isDark={isDark}
                  >
                    <SettingsRow
                      label="Glassium Music"
                      description={`${isJa ? 'バージョン' : 'Version'} ${MUSIC_APP_VERSION}`}
                      isDark={isDark}
                      right={
                        <button
                          type="button"
                          onClick={onOpenAbout}
                          className={actionBtnClass}
                        >
                          {isJa ? '詳細' : 'Details'}
                        </button>
                      }
                    />
                  </SettingsSection>
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {/* ====================================================================
          MODALS: Keyboard Shortcuts / Blocked Content / Local Reset Confirm
         ==================================================================== */}
      {shortcutsModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => {
            setCapturingShortcutKey(null);
            setShortcutsModalOpen(false);
          }}
          className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={cardStyle}
            className="w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {isJa ? 'キーボードショートカット' : 'Keyboard Shortcuts'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setCapturingShortcutKey(null);
                  setShortcutsModalOpen(false);
                }}
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="divide-y divide-white/[0.08]">
              {SHORTCUT_LABELS.map((item) => {
                const capturing = capturingShortcutKey === item.key;
                return (
                  <div
                    key={item.key}
                    className="py-2.5 flex items-center justify-between gap-3 text-[13px]"
                  >
                    <span>{isJa ? item.labelJa : item.labelEn}</span>
                    <button
                      type="button"
                      onClick={() => setCapturingShortcutKey(capturing ? null : item.key)}
                      className={`px-3 py-1 rounded-lg border font-mono text-[12px] cursor-pointer ${
                        capturing
                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                          : isDark
                          ? 'border-white/15 bg-white/[0.06]'
                          : 'border-slate-300 bg-slate-100'
                      }`}
                    >
                      {capturing
                        ? isJa
                          ? 'キーを入力...'
                          : 'Press key...'
                        : prefs.shortcuts[item.key]}
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => onUpdatePrefs({ shortcuts: { ...DEFAULT_SHORTCUTS } })}
                className={actionBtnClass}
              >
                {isJa ? '既定に戻す' : 'Reset Defaults'}
              </button>
              <button
                type="button"
                onClick={() => setShortcutsModalOpen(false)}
                className={actionBtnClass}
              >
                {isJa ? '完了' : 'Done'}
              </button>
            </div>
          </div>
        </div>
      )}

      {blockedModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setBlockedModalOpen(false)}
          className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={cardStyle}
            className="w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {isJa ? 'ブロックしたコンテンツ' : 'Blocked Content'}
              </h3>
              <button
                type="button"
                onClick={() => setBlockedModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={newBlockedKind}
                onChange={(e) =>
                  setNewBlockedKind(e.target.value as 'artist' | 'album' | 'track')
                }
                className={`${selectClass} min-w-[100px]`}
              >
                <option value="artist">{isJa ? '歌手' : 'Artist'}</option>
                <option value="album">{isJa ? 'アルバム' : 'Album'}</option>
                <option value="track">{isJa ? '曲' : 'Track'}</option>
              </select>
              <input
                type="text"
                value={newBlockedLabel}
                onChange={(e) => setNewBlockedLabel(e.target.value)}
                placeholder={isJa ? '名前を入力' : 'Enter name'}
                className={`${inputClass} flex-1 min-w-0`}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddBlockedItem();
                }}
              />
              <button
                type="button"
                onClick={handleAddBlockedItem}
                className={actionBtnClass}
              >
                {isJa ? '追加' : 'Add'}
              </button>
            </div>
            <div className="max-h-56 overflow-y-auto divide-y divide-white/[0.08]">
              {prefs.blockedItems.length === 0 ? (
                <p className="text-[12.5px] opacity-55 py-6 text-center">
                  {isJa
                    ? 'ブロック中の項目はありません'
                    : 'No blocked items yet'}
                </p>
              ) : (
                prefs.blockedItems.map((item) => (
                  <div
                    key={item.id}
                    className="py-2.5 flex items-center justify-between gap-2 text-[13px]"
                  >
                    <div className="min-w-0 truncate">
                      <span className="opacity-50 text-[11px] mr-2">
                        {item.kind === 'artist'
                          ? isJa
                            ? '歌手'
                            : 'Artist'
                          : item.kind === 'album'
                          ? isJa
                            ? 'アルバム'
                            : 'Album'
                          : isJa
                          ? '曲'
                          : 'Track'}
                      </span>
                      <span>{item.label}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdatePrefs({
                          blockedItems: prefs.blockedItems.filter((b) => b.id !== item.id),
                        })
                      }
                      className="p-1 opacity-60 hover:opacity-100 cursor-pointer"
                      aria-label={isJa ? '解除' : 'Remove'}
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {confirmLocalReset && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setConfirmLocalReset(false)}
          className="fixed inset-0 z-[100] bg-black/65 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={cardStyle}
            className="w-full max-w-sm rounded-2xl border p-5 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-bold text-rose-400">
              {isJa ? 'ローカルデータをリセットしますか？' : 'Reset all local data?'}
            </h3>
            <p className="text-[12.5px] opacity-70 leading-relaxed">
              {isJa
                ? 'この端末の再生履歴・設定・キャッシュを初期化します。クラウド同期済みのデータは削除されません。'
                : 'Clears local history, settings, and cache on this device. Cloud-synced data remains safe.'}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmLocalReset(false)}
                className={actionBtnClass}
              >
                {isJa ? 'キャンセル' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmLocalReset(false);
                  onResetLocalData();
                }}
                className="rounded-xl bg-rose-500 hover:bg-rose-400 text-white px-4 py-2 text-[13px] font-semibold cursor-pointer"
              >
                {isJa ? 'リセット実行' : 'Confirm Reset'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
