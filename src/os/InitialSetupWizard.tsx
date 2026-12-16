import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  UIStyle,
  DesignEngine,
  AccentColor,
  ACCENT_COLOR_PRESETS,
  UserProfile,
  ShellMode,
} from './types';
import { Theme, useOS } from './OSContext';
import { Icon } from './Icon';
import { AppLogo } from './AppLogo';
import {
  auth,
  googleProvider,
  signInWithPopup,
  db,
  doc,
  getDoc,
  setDoc,
} from './firebaseService';
import {
  loadGlassium6BetaConfig,
  saveGlassium6BetaConfig,
} from './glasispectMaterialEngine';

export interface InitialSetupResult {
  user: UserProfile;
  uiStyle: UIStyle;
  designEngine: DesignEngine;
  shellMode?: ShellMode;
  theme: Theme;
  accentColor: AccentColor;
}

interface InitialSetupWizardProps {
  initialUser: UserProfile | null;
  initialUiStyle: UIStyle;
  initialDesignEngine: DesignEngine;
  initialTheme: Theme;
  initialAccent: AccentColor;
  onComplete: (result: InitialSetupResult) => void;
}

interface OobeStylePreset {
  id: string;
  name: string;
  badgeJa: string;
  badgeEn: string;
  taglineJa: string;
  taglineEn: string;
  uiStyle: UIStyle;
  shellMode: ShellMode;
  designEngine: DesignEngine;
  accent: string;
  cardBg: string;
  textureCss?: React.CSSProperties;
  morphShellBg: string;
  morphFrameClass: string;
  morphFontFamily?: string;
  morphRadius: string;
  previewDockPosition: 'bottom-center' | 'bottom-full' | 'left' | 'top-and-dock' | 'metro';
  previewTrafficLights?: boolean;
  previewAccent: string;
}

const OOBE_STYLE_PRESETS: OobeStylePreset[] = [
  {
    id: 'glasispect2-glass',
    name: 'Glasispect UI 2: Glass',
    badgeJa: 'OS 6.0 推奨',
    badgeEn: 'OS 6.0 Flagship',
    taglineJa: 'プリズム屈折・高透明レンズ・Glass Lens',
    taglineEn: 'Prism refraction, fluid lens & Glass Lens',
    uiStyle: 'glasispect2-glass',
    shellMode: 'windows',
    designEngine: 'liquid-glass',
    accent: '#38bdf8',
    cardBg:
      'radial-gradient(circle at 22% 18%, rgba(255,255,255,0.42), transparent 40%), radial-gradient(circle at 82% 78%, rgba(244,114,182,0.45), transparent 46%), linear-gradient(135deg, #082f49 0%, #0284c7 44%, #6366f1 78%, #0f172a 100%)',
    textureCss: {
      boxShadow:
        'inset 0 1.5px 0 rgba(255,255,255,0.68), inset -1.5px 0 0 rgba(244,114,182,0.45), inset 1.5px 0 0 rgba(56,189,248,0.55)',
    },
    morphShellBg:
      'radial-gradient(ellipse at 25% 15%, rgba(56,189,248,0.28), transparent 55%), radial-gradient(ellipse at 80% 80%, rgba(168,85,247,0.24), transparent 55%), #030712',
    morphFrameClass:
      'bg-slate-950/55 backdrop-blur-3xl border border-white/30 shadow-[0_28px_80px_rgba(0,0,0,0.75),-2px_0_0_rgba(56,189,248,0.45),2px_0_0_rgba(244,114,182,0.4)]',
    morphRadius: '24px',
    previewDockPosition: 'bottom-center',
    previewAccent: '#38bdf8',
  },
  {
    id: 'glasispect2-material',
    name: 'Glasispect UI 2: Material',
    badgeJa: 'プロ質感',
    badgeEn: 'Pro Tactile',
    taglineJa: '本革シボ＆メタル質感・4辺ドック・Smart Hide',
    taglineEn: 'Pebble leather & metal grain, 4-edge dock & Smart Hide',
    uiStyle: 'glasispect2-material',
    shellMode: 'windows',
    designEngine: 'frosted-blur',
    accent: '#f59e0b',
    cardBg:
      'radial-gradient(circle at 18% 18%, rgba(251,191,36,0.26), transparent 44%), repeating-radial-gradient(circle at 0 0, rgba(255,255,255,0.06) 0, rgba(255,255,255,0.06) 1px, transparent 1px, transparent 5px), linear-gradient(145deg, #29201a 0%, #3d281c 48%, #181412 100%)',
    textureCss: {
      boxShadow: 'inset 0 1px 0 rgba(251,191,36,0.35), inset 0 -1px 0 rgba(0,0,0,0.65)',
    },
    morphShellBg:
      'radial-gradient(ellipse at 30% 20%, rgba(217,119,6,0.22), transparent 55%), radial-gradient(ellipse at 75% 85%, rgba(120,53,15,0.26), transparent 55%), #0c0a09',
    morphFrameClass:
      'bg-[#1c1917]/92 backdrop-blur-2xl border border-amber-300/25 shadow-[0_28px_72px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.22)]',
    morphRadius: '18px',
    previewDockPosition: 'left',
    previewAccent: '#f59e0b',
  },
  {
    id: 'glassium',
    name: 'Glasispect UI',
    badgeJa: '初代モデル',
    badgeEn: 'Original',
    taglineJa: 'Zero Border Line・クラシック流体ガラス',
    taglineEn: 'Zero Border Line · Classic liquid glass',
    uiStyle: 'glassium',
    shellMode: 'windows',
    designEngine: 'liquid-glass',
    accent: '#06b6d4',
    cardBg:
      'radial-gradient(circle at 75% 20%, rgba(34,211,238,0.45), transparent 45%), linear-gradient(135deg, #083344 0%, #0e7490 48%, #312e81 100%)',
    morphShellBg:
      'radial-gradient(ellipse at 50% 0%, rgba(6,182,212,0.24), transparent 60%), #020617',
    morphFrameClass:
      'bg-slate-900/75 backdrop-blur-2xl border border-cyan-300/25 shadow-[0_24px_65px_rgba(0,0,0,0.7)]',
    morphRadius: '20px',
    previewDockPosition: 'bottom-full',
    previewAccent: '#06b6d4',
  },
  {
    id: 'windows11',
    name: 'Windows 11',
    badgeJa: 'Fluent Mica',
    badgeEn: 'Fluent Mica',
    taglineJa: '青いBloomと中央配置の洗練タスクバー',
    taglineEn: 'Iconic blue Bloom & centered Mica taskbar',
    uiStyle: 'glassium',
    shellMode: 'windows11',
    designEngine: 'windows-mica',
    accent: '#3b82f6',
    cardBg:
      'radial-gradient(ellipse at 52% 48%, rgba(96,165,250,0.92) 0%, rgba(37,99,235,0.75) 32%, rgba(29,78,216,0.45) 56%, rgba(15,23,42,0.96) 85%)',
    morphShellBg:
      'radial-gradient(circle at 50% 45%, rgba(59,130,246,0.32), rgba(15,23,42,0.95) 65%)',
    morphFrameClass:
      'bg-slate-900/90 backdrop-blur-2xl border border-sky-300/20 shadow-[0_24px_64px_rgba(0,0,0,0.75)]',
    morphRadius: '14px',
    previewDockPosition: 'bottom-full',
    previewAccent: '#3b82f6',
  },
  {
    id: 'windows10',
    name: 'Windows 10',
    badgeJa: 'Fluent Dark',
    badgeEn: 'Fluent Dark',
    taglineJa: 'シャープなエッジとライブタイルスタート',
    taglineEn: 'Crisp rectilinear frame & live-tile start',
    uiStyle: 'glassium',
    shellMode: 'windows10',
    designEngine: 'dark-slate',
    accent: '#0284c7',
    cardBg:
      'linear-gradient(112deg, #020617 0%, #0c4a6e 42%, #0284c7 52%, #090d16 74%, #020617 100%)',
    morphShellBg: 'linear-gradient(135deg, #020617 0%, #082f49 55%, #020617 100%)',
    morphFrameClass:
      'bg-[#0a0f1d]/95 border border-sky-500/35 shadow-[0_22px_54px_rgba(0,0,0,0.85)]',
    morphRadius: '4px',
    previewDockPosition: 'bottom-full',
    previewAccent: '#0284c7',
  },
  {
    id: 'windows8',
    name: 'Windows 8.1',
    badgeJa: 'Metro Tiles',
    badgeEn: 'Metro Tiles',
    taglineJa: '鮮やかなタイルグリッド＆タッチ重視UI',
    taglineEn: 'Bold Metro tile grid & touch-forward flow',
    uiStyle: 'glassium',
    shellMode: 'windows8',
    designEngine: 'dark-slate',
    accent: '#14b8a6',
    cardBg:
      'repeating-linear-gradient(90deg, rgba(255,255,255,0.08) 0 1px, transparent 1px 28px), repeating-linear-gradient(0deg, rgba(255,255,255,0.08) 0 1px, transparent 1px 28px), linear-gradient(135deg, #0f766e 0%, #0d9488 45%, #0369a1 100%)',
    morphShellBg: 'linear-gradient(135deg, #042f2e 0%, #115e59 50%, #0c4a6e 100%)',
    morphFrameClass:
      'bg-[#07262a]/95 border border-teal-400/35 shadow-[0_24px_60px_rgba(0,0,0,0.8)]',
    morphRadius: '2px',
    previewDockPosition: 'metro',
    previewAccent: '#14b8a6',
  },
  {
    id: 'macos',
    name: 'macOS',
    badgeJa: 'Aqua Glass',
    badgeEn: 'Aqua Glass',
    taglineJa: '上部メニューバー・フローティングDock・3色信号ボタン',
    taglineEn: 'Top menu bar, floating Dock & traffic lights',
    uiStyle: 'macos',
    shellMode: 'mac',
    designEngine: 'frosted-blur',
    accent: '#f43f5e',
    cardBg:
      'radial-gradient(circle at 20% 20%, rgba(251,146,60,0.72), transparent 48%), radial-gradient(circle at 80% 75%, rgba(244,63,94,0.68), transparent 52%), linear-gradient(135deg, #1e1b4b 0%, #701a75 55%, #881337 100%)',
    morphShellBg:
      'radial-gradient(ellipse at 25% 20%, rgba(244,63,94,0.24), transparent 55%), radial-gradient(ellipse at 80% 80%, rgba(99,102,241,0.22), transparent 55%), #0c0a16',
    morphFrameClass:
      'bg-slate-950/72 backdrop-blur-3xl border border-white/20 shadow-[0_28px_72px_rgba(0,0,0,0.75)]',
    morphFontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Plus Jakarta Sans", sans-serif',
    morphRadius: '18px',
    previewDockPosition: 'top-and-dock',
    previewTrafficLights: true,
    previewAccent: '#f43f5e',
  },
  {
    id: 'ubuntu',
    name: 'Ubuntu',
    badgeJa: 'Yaru Linux',
    badgeEn: 'Yaru Linux',
    taglineJa: 'オーバージン＆オレンジ・左側常駐ランチャー',
    taglineEn: 'Aubergine & warm orange with left vertical launcher',
    uiStyle: 'glassium',
    shellMode: 'ubuntu',
    designEngine: 'dark-slate',
    accent: '#f97316',
    cardBg:
      'radial-gradient(circle at 82% 24%, rgba(249,115,22,0.85), transparent 48%), linear-gradient(135deg, #2c001e 0%, #5e2750 52%, #77216f 100%)',
    morphShellBg:
      'radial-gradient(circle at 75% 25%, rgba(233,84,32,0.28), transparent 55%), linear-gradient(145deg, #1d0415 0%, #2c001e 100%)',
    morphFrameClass:
      'bg-[#22141e]/92 backdrop-blur-xl border border-orange-400/30 shadow-[0_24px_65px_rgba(0,0,0,0.8)]',
    morphRadius: '14px',
    previewDockPosition: 'left',
    previewAccent: '#f97316',
  },
  {
    id: 'chromeos',
    name: 'ChromeOS',
    badgeJa: 'Material You',
    badgeEn: 'Material You',
    taglineJa: 'パステル調トナルサーフェスと丸みシェルフ',
    taglineEn: 'Pastel Material You tones & floating pill shelf',
    uiStyle: 'material3',
    shellMode: 'chromeos',
    designEngine: 'frosted-blur',
    accent: '#8b5cf6',
    cardBg:
      'radial-gradient(circle at 25% 25%, rgba(196,181,253,0.65), transparent 46%), radial-gradient(circle at 80% 78%, rgba(125,211,252,0.62), transparent 50%), linear-gradient(135deg, #2e1065 0%, #4c1d95 52%, #1e3a8a 100%)',
    morphShellBg:
      'radial-gradient(circle at 30% 20%, rgba(139,92,246,0.26), transparent 55%), radial-gradient(circle at 80% 80%, rgba(56,189,248,0.2), transparent 55%), #0f0d1c',
    morphFrameClass:
      'bg-[#19162b]/88 backdrop-blur-2xl border border-violet-300/25 shadow-[0_24px_64px_rgba(0,0,0,0.72)]',
    morphRadius: '28px',
    previewDockPosition: 'bottom-center',
    previewAccent: '#a78bfa',
  },
];

const AVATAR_CHOICES = ['🚀', '💎', '🌊', '🌙', '⚡', '🦊', '🎧', '🌌'];

function MiniatureDesktopPreview({
  preset,
  isJa,
}: {
  preset: OobeStylePreset;
  isJa: boolean;
}) {
  return (
    <div
      style={{ background: preset.cardBg, borderRadius: preset.morphRadius }}
      className="relative w-full h-full min-h-[260px] overflow-hidden border border-white/25 shadow-2xl transition-all duration-500 flex flex-col justify-between p-3 select-none"
    >
      {/* Subtle glossy overlay */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/10 via-transparent to-black/45" />

      {/* Top Bar (macOS / Ubuntu / Status) */}
      <div className="relative z-10 flex items-center justify-between px-2.5 py-1 rounded-lg bg-black/35 backdrop-blur-md text-[10px] text-white/90">
        <div className="flex items-center gap-1.5 font-semibold truncate">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: preset.previewAccent }}
          />
          <span className="truncate">{preset.name}</span>
        </div>
        <div className="flex items-center gap-1.5 font-mono text-[9px] text-white/75">
          <span>6.0</span>
          <span>12:00</span>
        </div>
      </div>

      {/* Central Miniature App Window */}
      <div className="relative z-10 flex-1 flex items-center justify-center py-3">
        {preset.previewDockPosition === 'metro' ? (
          <div className="grid grid-cols-3 gap-1.5 w-[86%] max-w-[230px]">
            <div className="col-span-2 h-14 bg-cyan-500/85 p-2 flex flex-col justify-end text-[9px] font-bold text-white shadow">
              {isJa ? 'スタート' : 'Start'}
            </div>
            <div className="h-14 bg-emerald-500/85 p-2 flex flex-col justify-end text-[9px] font-bold text-white shadow">
              {isJa ? '天気' : 'Weather'}
            </div>
            <div className="h-12 bg-amber-500/85 p-2 flex flex-col justify-end text-[9px] font-bold text-white shadow">
              {isJa ? '音楽' : 'Music'}
            </div>
            <div className="col-span-2 h-12 bg-indigo-500/85 p-2 flex flex-col justify-end text-[9px] font-bold text-white shadow">
              GlassiumOS 6
            </div>
          </div>
        ) : (
          <motion.div
            key={preset.id}
            initial={{ opacity: 0, scale: 0.94, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 24 }}
            style={{ borderRadius: preset.morphRadius }}
            className="w-[88%] max-w-[245px] bg-slate-950/65 backdrop-blur-xl border border-white/25 shadow-2xl overflow-hidden"
          >
            {/* Mini Titlebar */}
            <div className="h-6 px-2.5 flex items-center justify-between border-b border-white/10 bg-white/[0.06]">
              {preset.previewTrafficLights ? (
                <div className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#ff5f56]" />
                  <span className="w-2 h-2 rounded-full bg-[#ffbd2e]" />
                  <span className="w-2 h-2 rounded-full bg-[#27c93f]" />
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-sm"
                    style={{ backgroundColor: preset.previewAccent }}
                  />
                  <span className="text-[9px] font-semibold text-white/85">GlassiumOS 6</span>
                </div>
              )}
              {!preset.previewTrafficLights && (
                <div className="flex items-center gap-1 opacity-55">
                  <span className="w-2 h-0.5 bg-white" />
                  <span className="w-2 h-2 border border-white/80" />
                  <span className="w-2 h-2 bg-rose-400/80 rounded-[1px]" />
                </div>
              )}
            </div>
            {/* Mini Body */}
            <div className="p-2.5 space-y-2">
              <div className="flex items-center gap-2">
                <div
                  className="w-7 h-7 rounded-lg shrink-0 flex items-center justify-center text-white text-[10px] font-bold"
                  style={{ backgroundColor: `${preset.previewAccent}44`, border: `1px solid ${preset.previewAccent}` }}
                >
                  6
                </div>
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="h-2 w-24 rounded-full bg-white/75" />
                  <div className="h-1.5 w-16 rounded-full bg-white/30" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <div className="h-8 rounded-lg bg-white/10 border border-white/10" />
                <div
                  className="h-8 rounded-lg border border-white/15"
                  style={{ backgroundColor: `${preset.previewAccent}33` }}
                />
              </div>
            </div>
          </motion.div>
        )}
      </div>

      {/* Mini Left Sidebar or Bottom Dock/Taskbar */}
      {preset.previewDockPosition === 'left' ? (
        <div className="pointer-events-none absolute left-2 top-11 bottom-3 w-7 rounded-xl bg-black/55 backdrop-blur-lg border border-white/15 flex flex-col items-center justify-center gap-1.5">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className="w-3.5 h-3.5 rounded-md"
              style={{
                backgroundColor: i === 0 ? preset.previewAccent : 'rgba(255,255,255,0.22)',
              }}
            />
          ))}
        </div>
      ) : preset.previewDockPosition === 'bottom-full' ? (
        <div className="relative z-10 h-6 -mx-3 -mb-3 px-3 bg-black/60 backdrop-blur-xl border-t border-white/15 flex items-center justify-center gap-1.5">
          {[0, 1, 2, 3, 4].map((i) => (
            <span
              key={i}
              className="w-3.5 h-3.5 rounded"
              style={{
                backgroundColor: i === 0 ? preset.previewAccent : 'rgba(255,255,255,0.28)',
              }}
            />
          ))}
        </div>
      ) : (
        <div className="relative z-10 mx-auto px-3 py-1.5 rounded-full bg-black/45 backdrop-blur-xl border border-white/20 flex items-center gap-2 shadow-lg">
          {[0, 1, 2, 3, 4].map((i) => (
            <span
              key={i}
              className="w-3.5 h-3.5 rounded-lg"
              style={{
                backgroundColor: i === 1 ? preset.previewAccent : 'rgba(255,255,255,0.28)',
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export const InitialSetupWizard: React.FC<InitialSetupWizardProps> = ({
  initialUser,
  initialTheme,
  initialAccent,
  onComplete,
}) => {
  const { language, setLanguage } = useOS();
  const isJa = language === 'ja';

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [name, setName] = useState(initialUser?.name || '');
  const [avatar, setAvatar] = useState(initialUser?.avatar || '🚀');
  const [pin, setPin] = useState(initialUser?.pin || '');
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleNote, setGoogleNote] = useState<string | null>(null);

  // Step 2: Provisional vs Hovered vs Confirmed (for Dissolve Morph)
  const [selectedPresetId, setSelectedPresetId] = useState<string>('glasispect2-glass');
  const [hoveredPresetId, setHoveredPresetId] = useState<string | null>(null);
  const [committedPreset, setCommittedPreset] = useState<OobeStylePreset | null>(null);
  const [dissolveMorphPreset, setDissolveMorphPreset] = useState<OobeStylePreset | null>(null);

  // Step 3: Theme & Accent
  const [chosenTheme, setChosenTheme] = useState<Theme>(initialTheme || 'dark');
  const [chosenAccent, setChosenAccent] = useState<AccentColor>(initialAccent || 'cyan');

  const selectedPreset =
    OOBE_STYLE_PRESETS.find((p) => p.id === selectedPresetId) || OOBE_STYLE_PRESETS[0];
  const previewPreset =
    (hoveredPresetId && OOBE_STYLE_PRESETS.find((p) => p.id === hoveredPresetId)) || selectedPreset;

  const handleGoogleSignIn = async () => {
    setGoogleBusy(true);
    setGoogleNote(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const fbUser = cred.user;
      if (fbUser.displayName) setName(fbUser.displayName);
      try {
        const snap = await getDoc(doc(db, 'users', fbUser.uid));
        if (snap.exists()) {
          const data = snap.data();
          if (data.profile?.name) setName(data.profile.name);
        }
      } catch {
        // Ignore Firestore read error if offline
      }
      setGoogleNote(
        isJa ? 'Googleアカウントを連携しました。' : 'Connected with your Google account.'
      );
    } catch {
      setGoogleNote(
        isJa
          ? 'このままローカルアカウントで続行できます。'
          : 'You can continue directly with a local account.'
      );
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleConfirmStep2WithMorph = () => {
    const target = selectedPreset;
    setDissolveMorphPreset(target);
    // Mid-dissolve: transform entire OOBE shell simultaneously into the selected UI mode
    window.setTimeout(() => {
      setCommittedPreset(target);
      setChosenAccent(target.accent);
      setStep(3);
    }, 340);
    window.setTimeout(() => {
      setDissolveMorphPreset(null);
    }, 860);
  };

  const handleFinishSetup = () => {
    const finalPreset = committedPreset || selectedPreset;
    const finalName = name.trim() || (isJa ? 'ゲスト' : 'Guest');
    const finalUser: UserProfile = {
      name: finalName,
      avatar,
      pin: pin.trim() || undefined,
      createdAt: initialUser?.createdAt || Date.now(),
    };

    // Sync Glasispect UI 2: Material engine config cleanly when Material is selected
    const betaCfg = loadGlassium6BetaConfig();
    if (finalPreset.uiStyle === 'glasispect2-material') {
      saveGlassium6BetaConfig({
        ...betaCfg,
        betaEnabled: true,
        uiDesignStyle: 'glasispect-material',
        dockSurfaceStyle: 'glasispect-material',
        taskbarVariant: 'dock',
        barPosition: 'bottom',
        autoHideMode: 'smart-overlap',
      });
    } else if (finalPreset.uiStyle === 'glasispect2-glass') {
      saveGlassium6BetaConfig({
        ...betaCfg,
        betaEnabled: false,
        uiDesignStyle: 'glass-ui',
        taskbarVariant: 'glassium5-default',
      });
    }

    // Best-effort Firebase sync if signed in
    if (auth.currentUser) {
      setDoc(
        doc(db, 'users', auth.currentUser.uid),
        {
          profile: finalUser,
          settings: {
            uiStyle: finalPreset.uiStyle,
            designEngine: finalPreset.designEngine,
            theme: chosenTheme,
            accentColor: chosenAccent,
          },
          updatedAt: Date.now(),
        },
        { merge: true }
      ).catch(() => {});
    }

    onComplete({
      user: finalUser,
      uiStyle: finalPreset.uiStyle,
      designEngine: finalPreset.designEngine,
      shellMode: finalPreset.shellMode,
      theme: chosenTheme,
      accentColor: chosenAccent,
    });
  };

  const isMorphed = Boolean(committedPreset && step >= 3);
  const activeAccentHex = committedPreset ? committedPreset.accent : '#38bdf8';

  const stepLabels = isJa
    ? ['アカウント', 'UIスタイル', '外観テーマ', '開始準備']
    : ['Account', 'UI Style', 'Appearance', 'Ready'];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.35 }}
      style={{
        background: isMorphed && committedPreset ? committedPreset.morphShellBg : '#000000',
        fontFamily: isMorphed && committedPreset?.morphFontFamily ? committedPreset.morphFontFamily : undefined,
      }}
      className="fixed inset-0 z-[9000] bg-black flex items-center justify-center p-3 sm:p-6 overflow-hidden select-none text-white transition-all duration-700"
    >
      {/* Full-Screen Dissolve-Morph Overlay triggered when confirming Step 2 */}
      <AnimatePresence>
        {dissolveMorphPreset && (
          <motion.div
            key="oobe-dissolve-morph"
            initial={{ opacity: 0.92, scale: 0.65, filter: 'blur(0px)' }}
            animate={{ opacity: 0, scale: 1.95, filter: 'blur(52px)' }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.82, ease: [0.22, 1, 0.36, 1] }}
            style={{ background: dissolveMorphPreset.cardBg }}
            className="pointer-events-none fixed inset-0 z-[9500]"
          />
        )}
      </AnimatePresence>

      {/* Main OOBE Window Container (Clean, Pitch-Black -> Morphed UI, Zero bottom mini-icon bar) */}
      <motion.div
        layout
        style={{
          borderRadius: isMorphed && committedPreset ? committedPreset.morphRadius : '24px',
        }}
        className={`relative z-10 w-full max-w-5xl h-[min(88vh,680px)] flex flex-col overflow-hidden transition-all duration-700 ${
          isMorphed && committedPreset
            ? committedPreset.morphFrameClass
            : 'bg-[#09090b] border border-white/15 shadow-[0_32px_90px_rgba(0,0,0,0.95)]'
        }`}
      >
        {/* Top Header Bar: Brand, Step Indicator, Language Switcher */}
        <div className="shrink-0 px-6 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AppLogo size={26} />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight text-white">GlassiumOS 6.0</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/10 text-sky-300">
                  SETUP
                </span>
              </div>
              <div className="text-[11px] text-white/50">
                {isJa
                  ? `ステップ ${step} / 4 — ${stepLabels[step - 1]}`
                  : `Step ${step} of 4 — ${stepLabels[step - 1]}`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Step Progress Dots */}
            <div className="hidden sm:flex items-center gap-1.5">
              {[1, 2, 3, 4].map((s) => (
                <div
                  key={s}
                  style={{
                    backgroundColor: s <= step ? activeAccentHex : 'rgba(255,255,255,0.16)',
                  }}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    s === step ? 'w-7' : 'w-2'
                  }`}
                />
              ))}
            </div>

            {/* Single-language switcher */}
            <div className="flex items-center rounded-lg bg-white/[0.06] border border-white/10 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setLanguage('ja')}
                className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
                  isJa ? 'bg-white text-black' : 'text-white/60 hover:text-white'
                }`}
              >
                日本語
              </button>
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`px-2.5 py-1 rounded-md font-semibold transition cursor-pointer ${
                  !isJa ? 'bg-white text-black' : 'text-white/60 hover:text-white'
                }`}
              >
                English
              </button>
            </div>
          </div>
        </div>

        {/* Step Content Area (Strict flex-1 min-h-0 so Step 2 scrolls cleanly without overlapping footer) */}
        <div className="flex-1 min-h-0 overflow-hidden px-6 py-5 flex flex-col">
          <AnimatePresence mode="wait">
            {/* ============================================================
                STEP 1: ACCOUNT & WELCOME (Pitch-Black)
               ============================================================ */}
            {step === 1 && (
              <motion.div
                key="oobe-step-1"
                initial={{ opacity: 0, x: 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -24 }}
                transition={{ duration: 0.25 }}
                className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-6 items-center"
              >
                <div className="space-y-4">
                  <div className="inline-flex items-center gap-2 text-xs font-mono text-sky-400">
                    <Icon name="Sparkles" size={14} />
                    <span>{isJa ? 'ようこそ、GlassiumOS 6.0 へ' : 'Welcome to GlassiumOS 6.0'}</span>
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight text-white">
                    {isJa
                      ? 'まずはプロフィールを作成しましょう'
                      : 'Create your GlassiumOS profile'}
                  </h1>
                  <p className="text-xs sm:text-sm text-white/60 leading-relaxed">
                    {isJa
                      ? 'ユーザー名とアイコンを設定してセットアップを開始します。ローカルアカウントのままオフラインでも利用できます。'
                      : 'Choose a display name and avatar to begin. Works smoothly offline with a local profile or synced via Google.'}
                  </p>

                  <div className="pt-2">
                    <button
                      type="button"
                      disabled={googleBusy}
                      onClick={handleGoogleSignIn}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-xs font-semibold text-white transition cursor-pointer disabled:opacity-50"
                    >
                      <Icon name="Globe" size={15} className="text-sky-400" />
                      <span>
                        {googleBusy
                          ? isJa
                            ? '接続中...'
                            : 'Connecting...'
                          : isJa
                          ? 'Googleアカウントで続行（任意）'
                          : 'Sign in with Google (Optional)'}
                      </span>
                    </button>
                    {googleNote && (
                      <div className="mt-2 text-[11px] text-sky-300">{googleNote}</div>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-5 space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-white/75">
                      {isJa ? 'ユーザー名' : 'Display Name'}
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder={isJa ? '例: ユーザー' : 'e.g. Alex'}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-black/70 border border-white/15 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-sky-400"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-white/75">
                      {isJa ? 'アバターアイコン' : 'Avatar'}
                    </label>
                    <div className="grid grid-cols-8 gap-1.5">
                      {AVATAR_CHOICES.map((emo) => (
                        <button
                          key={emo}
                          type="button"
                          onClick={() => setAvatar(emo)}
                          className={`h-9 rounded-xl text-base flex items-center justify-center transition cursor-pointer ${
                            avatar === emo
                              ? 'bg-sky-500/30 border border-sky-400 scale-105'
                              : 'bg-white/[0.05] border border-white/10 hover:bg-white/10'
                          }`}
                        >
                          {emo}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-white/75">
                      {isJa ? 'ロック画面PIN（任意・4桁）' : 'Lock Screen PIN (Optional)'}
                    </label>
                    <input
                      type="password"
                      maxLength={8}
                      value={pin}
                      onChange={(e) => setPin(e.target.value)}
                      placeholder={isJa ? '未入力ならPINなしで即ログイン' : 'Leave blank for instant sign-in'}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-black/70 border border-white/15 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-sky-400"
                    />
                  </div>
                </div>
              </motion.div>
            )}

            {/* ============================================================
                STEP 2: ICONIC TEXTURED UI STYLE CARDS + LIVE MINIATURE PREVIEW
               ============================================================ */}
            {step === 2 && (
              <motion.div
                key="oobe-step-2"
                initial={{ opacity: 0, x: 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -24 }}
                transition={{ duration: 0.25 }}
                className="flex-1 min-h-0 flex flex-col gap-4"
              >
                <div className="shrink-0">
                  <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                    {isJa ? 'UIスタイルを選択してください' : 'Choose your UI Style'}
                  </h2>
                  <p className="text-xs text-white/55 mt-0.5">
                    {isJa
                      ? 'カードにホバー・選択すると右側のライブプレビューが変化し、「次へ（決定）」で画面全体が溶け込むように変身します。'
                      : 'Hover or pick a card to preview it live on the right. Click Next to morph the entire system into your chosen style.'}
                  </p>
                </div>

                {/* Split Layout: Left scrollable 9-card grid + Right Live Miniature Preview */}
                <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4">
                  {/* Scrollable Cards Grid (overflow-y-auto, zero footer overlap) */}
                  <div className="lg:col-span-7 min-h-0 overflow-y-auto pr-1.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 content-start pb-2">
                    {OOBE_STYLE_PRESETS.map((preset) => {
                      const isSelected = selectedPresetId === preset.id;
                      return (
                        <motion.button
                          key={preset.id}
                          type="button"
                          whileHover={{ y: -4, scale: 1.02 }}
                          whileTap={{ scale: 0.985 }}
                          transition={{ type: 'spring', stiffness: 380, damping: 24 }}
                          onMouseEnter={() => setHoveredPresetId(preset.id)}
                          onMouseLeave={() => setHoveredPresetId(null)}
                          onClick={() => setSelectedPresetId(preset.id)}
                          style={{
                            background: preset.cardBg,
                            ...(preset.textureCss || {}),
                          }}
                          className={`relative text-left rounded-2xl p-3.5 min-h-[96px] flex flex-col justify-between overflow-hidden cursor-pointer transition-shadow ${
                            isSelected
                              ? 'ring-2 ring-white shadow-[0_14px_34px_rgba(0,0,0,0.75)]'
                              : 'border border-white/20 opacity-90 hover:opacity-100 hover:shadow-[0_14px_30px_rgba(0,0,0,0.7)]'
                          }`}
                        >
                          {/* Contrast scrim for guaranteed legibility */}
                          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-black/15" />

                          <div className="relative z-10 flex items-center justify-between gap-2">
                            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-black/45 border border-white/20 text-white/95">
                              {isJa ? preset.badgeJa : preset.badgeEn}
                            </span>
                            {isSelected && (
                              <span className="w-5 h-5 rounded-full bg-white text-black flex items-center justify-center shadow">
                                <Icon name="Check" size={12} />
                              </span>
                            )}
                          </div>

                          <div className="relative z-10 mt-2">
                            <div className="text-sm font-extrabold text-white drop-shadow">
                              {preset.name}
                            </div>
                            <div className="text-[11px] text-white/80 leading-snug line-clamp-2 mt-0.5">
                              {isJa ? preset.taglineJa : preset.taglineEn}
                            </div>
                          </div>
                        </motion.button>
                      );
                    })}
                  </div>

                  {/* Right Live Miniature Preview Frame */}
                  <div className="lg:col-span-5 min-h-[240px] flex flex-col gap-2.5">
                    <div className="flex items-center justify-between text-[11px] text-white/60 px-1">
                      <span className="font-semibold text-white/85">
                        {isJa ? 'ライブミニチュアプレビュー' : 'Live Miniature Preview'}
                      </span>
                      <span className="font-mono text-sky-300">{previewPreset.name}</span>
                    </div>
                    <div className="flex-1 min-h-0">
                      <MiniatureDesktopPreview preset={previewPreset} isJa={isJa} />
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* ============================================================
                STEP 3: APPEARANCE & ACCENT (Already Morphed into Chosen UI!)
               ============================================================ */}
            {step === 3 && (
              <motion.div
                key="oobe-step-3"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, x: -24 }}
                transition={{ duration: 0.3 }}
                className="flex-1 min-h-0 overflow-y-auto space-y-6 py-2"
              >
                <div>
                  <div className="text-xs font-mono text-sky-300 mb-1">
                    {(committedPreset || selectedPreset).name}
                  </div>
                  <h2 className="text-2xl font-extrabold tracking-tight text-white">
                    {isJa ? 'テーマとアクセントカラーを調整' : 'Customize Theme & Accent'}
                  </h2>
                  <p className="text-xs text-white/65 mt-1">
                    {isJa
                      ? '選択したUIスタイルに合わせて、ダーク/ライトテーマとシステムカラーを仕上げます。'
                      : 'Fine-tune dark or light mode and your primary system accent color.'}
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <button
                    type="button"
                    onClick={() => setChosenTheme('dark')}
                    className={`p-5 rounded-2xl border text-left transition cursor-pointer flex items-center justify-between ${
                      chosenTheme === 'dark'
                        ? 'bg-slate-950/80 border-sky-400 ring-1 ring-sky-400/50'
                        : 'bg-white/[0.04] border-white/15 hover:bg-white/[0.08]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-slate-900 border border-white/15 flex items-center justify-center text-sky-300">
                        <Icon name="Moon" size={20} />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-white">
                          {isJa ? 'ダークモード' : 'Dark Mode'}
                        </div>
                        <div className="text-xs text-white/55">
                          {isJa ? '光学ガラスとネオンが映える深い黒' : 'Deep contrast tailored for optical glass'}
                        </div>
                      </div>
                    </div>
                    {chosenTheme === 'dark' && <Icon name="CheckCircle2" size={18} className="text-sky-400" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setChosenTheme('light')}
                    className={`p-5 rounded-2xl border text-left transition cursor-pointer flex items-center justify-between ${
                      chosenTheme === 'light'
                        ? 'bg-white/15 border-sky-400 ring-1 ring-sky-400/50'
                        : 'bg-white/[0.04] border-white/15 hover:bg-white/[0.08]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-white text-slate-900 flex items-center justify-center">
                        <Icon name="Sun" size={20} />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-white">
                          {isJa ? 'ライトモード' : 'Light Mode'}
                        </div>
                        <div className="text-xs text-white/55">
                          {isJa ? '明るく透き通るフロストホワイト' : 'Bright translucent frosted glass'}
                        </div>
                      </div>
                    </div>
                    {chosenTheme === 'light' && <Icon name="CheckCircle2" size={18} className="text-sky-400" />}
                  </button>
                </div>

                <div className="space-y-2.5">
                  <div className="text-xs font-bold text-white/80">
                    {isJa ? 'アクセントカラー' : 'Accent Color'}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                    {ACCENT_COLOR_PRESETS.map((preset) => {
                      const active = chosenAccent === preset.id || chosenAccent === preset.hex;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setChosenAccent(preset.id)}
                          className={`p-2.5 rounded-xl border flex flex-col items-center gap-1.5 transition cursor-pointer ${
                            active
                              ? 'bg-white/15 border-white shadow-lg'
                              : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.09]'
                          }`}
                        >
                          <span
                            className="w-6 h-6 rounded-full shadow-inner border border-white/40"
                            style={{ backgroundColor: preset.hex }}
                          />
                          <span className="text-[11px] font-semibold text-white/90">
                            {isJa ? preset.labelJa : preset.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}

            {/* ============================================================
                STEP 4: READY TO LAUNCH (Triggers Switch 2 Staged Boot!)
               ============================================================ */}
            {step === 4 && (
              <motion.div
                key="oobe-step-4"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3 }}
                className="flex-1 min-h-0 flex flex-col items-center justify-center text-center space-y-5 px-4"
              >
                <motion.div
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 280, damping: 20 }}
                  style={{
                    background: (committedPreset || selectedPreset).cardBg,
                    borderRadius: (committedPreset || selectedPreset).morphRadius,
                  }}
                  className="w-20 h-20 border border-white/35 shadow-2xl flex items-center justify-center text-3xl"
                >
                  {avatar}
                </motion.div>

                <div className="space-y-2 max-w-lg">
                  <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                    {isJa
                      ? `準備が整いました、${name.trim() || 'ゲスト'}さん`
                      : `Everything is ready, ${name.trim() || 'Guest'}`}
                  </h2>
                  <p className="text-xs sm:text-sm text-white/65 leading-relaxed">
                    {isJa
                      ? `${(committedPreset || selectedPreset).name} で GlassiumOS 6.0 を起動します。起動後にお使いの端末に最適な操作モードも自動案内します。`
                      : `Launching GlassiumOS 6.0 with ${(committedPreset || selectedPreset).name}. Your device will also be detected automatically on startup.`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2 text-[11px]">
                  <span className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 font-semibold text-white">
                    {(committedPreset || selectedPreset).name}
                  </span>
                  <span className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 text-white/85">
                    {chosenTheme === 'dark'
                      ? isJa
                        ? 'ダークモード'
                        : 'Dark Mode'
                      : isJa
                      ? 'ライトモード'
                      : 'Light Mode'}
                  </span>
                  <span className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 text-sky-300 font-mono">
                    v6.0.0
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Clean Footer Action Bar (Zero mini-icon bar, zero overlap with cards) */}
        <div className="shrink-0 px-6 py-4 border-t border-white/10 flex items-center justify-between bg-black/35">
          <div>
            {step > 1 && (
              <button
                type="button"
                onClick={() => {
                  if (step === 3) {
                    setCommittedPreset(null);
                  }
                  setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : s));
                }}
                className="px-4 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-xs font-semibold text-white transition cursor-pointer"
              >
                {isJa ? '戻る' : 'Back'}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {step === 1 && (
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-5 py-2.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 text-xs font-extrabold transition cursor-pointer shadow-lg"
              >
                {isJa ? '次へ' : 'Next'}
              </button>
            )}

            {step === 2 && (
              <button
                type="button"
                onClick={handleConfirmStep2WithMorph}
                style={{ backgroundColor: selectedPreset.accent }}
                className="px-6 py-2.5 rounded-xl text-slate-950 text-xs font-extrabold hover:brightness-110 transition cursor-pointer shadow-lg flex items-center gap-1.5"
              >
                <span>{isJa ? '次へ（決定）' : 'Next (Confirm)'}</span>
                <Icon name="ArrowRight" size={14} />
              </button>
            )}

            {step === 3 && (
              <button
                type="button"
                onClick={() => setStep(4)}
                style={{ backgroundColor: activeAccentHex }}
                className="px-6 py-2.5 rounded-xl text-slate-950 text-xs font-extrabold hover:brightness-110 transition cursor-pointer shadow-lg"
              >
                {isJa ? '次へ' : 'Next'}
              </button>
            )}

            {step === 4 && (
              <button
                type="button"
                onClick={handleFinishSetup}
                style={{ backgroundColor: activeAccentHex }}
                className="px-7 py-2.5 rounded-xl text-slate-950 text-xs font-black hover:brightness-110 transition cursor-pointer shadow-[0_0_28px_rgba(56,189,248,0.45)] flex items-center gap-2"
              >
                <Icon name="Sparkles" size={15} />
                <span>{isJa ? 'GlassiumOSを開始する' : 'Start GlassiumOS'}</span>
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
