import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useOS, Wallpaper } from '../OSContext';
import { MOBILE_OS_MODES, MobileOSMode, ACCENT_COLOR_PRESETS, AccentColor } from '../types';
import { Icon } from '../Icon';
import { AppLogo } from '../AppLogo';

interface MobileOOBEProps {
  onFinish: () => void;
  canCancel?: boolean;
}

const MOBILE_WALLPAPER_CHOICES: { id: Wallpaper; labelJa: string; labelEn: string; swatch: string }[] = [
  {
    id: 'live2d',
    labelJa: 'オーロラシルク',
    labelEn: 'Aurora Silk',
    swatch: 'linear-gradient(135deg, #06b6d4 0%, #6366f1 55%, #ec4899 100%)',
  },
  {
    id: 'dynamic-world',
    labelJa: 'ダイナミック天気',
    labelEn: 'Dynamic World',
    swatch: 'linear-gradient(135deg, #0ea5e9 0%, #38bdf8 48%, #1e3a8a 100%)',
  },
  {
    id: 'space',
    labelJa: 'ディープスペース',
    labelEn: 'Deep Space',
    swatch: 'linear-gradient(135deg, #090d1a 0%, #312e81 55%, #020617 100%)',
  },
  {
    id: 'sunset',
    labelJa: 'サンセット',
    labelEn: 'Sunset',
    swatch: 'linear-gradient(135deg, #fb923c 0%, #e11d48 55%, #3b0764 100%)',
  },
];

const AVATAR_EMOJIS = ['🚀', '💎', '🌊', '🌙', '⚡', '🦊', '🎧', '🌌'];

export const MobileOOBE: React.FC<MobileOOBEProps> = ({ onFinish, canCancel = false }) => {
  const {
    language,
    setLanguage,
    mobileOsMode,
    setMobileOsMode,
    theme,
    setTheme,
    wallpaper,
    setWallpaper,
    accentColor,
    setAccentColor,
    user,
    setUser,
    playSound,
  } = useOS();

  const [step, setStep] = useState<number>(0);
  const [selectedMode, setSelectedMode] = useState<MobileOSMode>(mobileOsMode);
  const [name, setName] = useState<string>(user?.name || 'User');
  const [avatar, setAvatar] = useState<string>(user?.avatar || '🚀');

  const isJa = language === 'ja';
  const totalSteps = 4;

  const activeModeMeta = MOBILE_OS_MODES.find((m) => m.id === selectedMode) || MOBILE_OS_MODES[0];

  const handleComplete = () => {
    playSound('open');
    setMobileOsMode(selectedMode);
    const trimmed = name.trim() || 'User';
    setUser({
      ...(user || {}),
      name: trimmed,
      avatar,
      createdAt: user?.createdAt || Date.now(),
    });
    try {
      localStorage.setItem('glassium_mobile_setup_completed', 'true');
      localStorage.setItem('glassium_setup_completed', 'true');
    } catch {
      // ignore storage failure
    }
    onFinish();
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="absolute inset-0 z-[900] flex flex-col overflow-hidden text-white select-none"
      style={{ background: activeModeMeta.cardGradient }}
    >
      {/* Subtle top scrim */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/35 via-black/25 to-black/75" />

      {/* Top progress bar & optional skip */}
      <div className="relative z-10 flex items-center justify-between gap-3 px-5 pt-4 pb-2 shrink-0">
        <div className="flex items-center gap-1.5 flex-1">
          {Array.from({ length: totalSteps }).map((_, idx) => (
            <div
              key={idx}
              className={`h-1 flex-1 rounded-full transition-all duration-300 ${
                idx <= step ? 'bg-white' : 'bg-white/20'
              }`}
            />
          ))}
        </div>
        {canCancel && (
          <button
            type="button"
            onClick={() => {
              playSound('click');
              onFinish();
            }}
            className="min-h-[36px] px-2.5 text-xs font-medium text-white/75 hover:text-white cursor-pointer whitespace-nowrap"
          >
            {isJa ? '閉じる' : 'Close'}
          </button>
        )}
      </div>

      {/* Main scrollable step canvas */}
      <div className="relative z-10 flex-1 overflow-y-auto px-5 py-3">
        <AnimatePresence mode="wait">
          {step === 0 && (
            <motion.div
              key="mobile-oobe-0"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.22 }}
              className="flex min-h-full flex-col justify-between gap-6 py-4"
            >
              <div className="space-y-4 text-center pt-4">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-white/12 backdrop-blur-2xl border border-white/25 shadow-2xl">
                  <AppLogo size={38} />
                </div>
                <div className="space-y-2">
                  <div className="text-xs font-medium tracking-wide text-white/65">
                    GlassiumOS 6 U1 FIX 1 · Mobile
                  </div>
                  <h1 className="text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
                    {isJa ? 'こんにちは' : 'Hello'}
                  </h1>
                  <p className="mx-auto max-w-[280px] text-sm leading-relaxed text-white/75">
                    {isJa
                      ? 'スマートフォンに最適化された GlassiumOS 6 モバイル体験を数ステップで準備します。'
                      : 'Set up your touch-first GlassiumOS 6 mobile experience in a few quick steps.'}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="text-xs font-medium text-white/65 px-1">
                  {isJa ? '表示言語を選択' : 'Select Language'}
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      playSound('click');
                      setLanguage('ja');
                    }}
                    className={`min-h-[52px] rounded-2xl border px-4 py-3 text-left transition cursor-pointer ${
                      language === 'ja'
                        ? 'bg-white text-slate-950 border-white font-semibold shadow-lg'
                        : 'bg-white/10 text-white border-white/15 hover:bg-white/15'
                    }`}
                  >
                    <div className="text-sm font-semibold">日本語</div>
                    <div className={`text-[11px] ${language === 'ja' ? 'text-slate-600' : 'text-white/60'}`}>
                      Japanese
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playSound('click');
                      setLanguage('en');
                    }}
                    className={`min-h-[52px] rounded-2xl border px-4 py-3 text-left transition cursor-pointer ${
                      language === 'en'
                        ? 'bg-white text-slate-950 border-white font-semibold shadow-lg'
                        : 'bg-white/10 text-white border-white/15 hover:bg-white/15'
                    }`}
                  >
                    <div className="text-sm font-semibold">English</div>
                    <div className={`text-[11px] ${language === 'en' ? 'text-slate-600' : 'text-white/60'}`}>
                      英語
                    </div>
                  </button>
                </div>
              </div>
            </motion.div>
          )}

          {step === 1 && (
            <motion.div
              key="mobile-oobe-1"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.22 }}
              className="space-y-4 py-2"
            >
              <div className="space-y-1">
                <h2 className="text-2xl font-bold tracking-tight [text-wrap:balance]">
                  {isJa ? 'モバイル OS モードを選択' : 'Choose Mobile OS Mode'}
                </h2>
                <p className="text-xs leading-relaxed text-white/70">
                  {isJa
                    ? '操作スタイルやコントロールセンターのデザインをいつでも切り替えられます。'
                    : 'Pick your preferred navigation, control center, and home screen style. You can switch anytime.'}
                </p>
              </div>

              <div className="space-y-2.5">
                {MOBILE_OS_MODES.map((mode) => {
                  const active = selectedMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => {
                        playSound('click');
                        setSelectedMode(mode.id);
                        setMobileOsMode(mode.id);
                      }}
                      className={`w-full min-h-[76px] rounded-2xl border p-3.5 text-left transition cursor-pointer flex items-center gap-3.5 ${
                        active
                          ? 'bg-white/18 border-white/70 shadow-xl ring-1 ring-white/40'
                          : 'bg-black/25 border-white/15 hover:bg-white/10'
                      }`}
                    >
                      <div
                        className="h-12 w-12 shrink-0 rounded-2xl border border-white/25 shadow-inner flex flex-col items-center justify-between p-1.5"
                        style={{ background: mode.cardGradient }}
                      >
                        {mode.id === 'ios26' ? (
                          <span className="h-1.5 w-5 rounded-full bg-black/85" />
                        ) : mode.id === 'hyperos3' ? (
                          <span className="text-[9px] font-bold tabular-nums text-white/90">09:41</span>
                        ) : (
                          <span className="h-1 w-4 rounded-full bg-white/50" />
                        )}
                        <div className="flex gap-1">
                          <span className="h-2 w-2 rounded-sm bg-white/80" />
                          <span className="h-2 w-2 rounded-sm bg-white/55" />
                          <span className="h-2 w-2 rounded-sm bg-white/55" />
                        </div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-white truncate">{mode.name}</span>
                          {active && <Icon name="Check" size={16} className="text-white shrink-0" />}
                        </div>
                        <p className="mt-0.5 text-[11px] leading-snug text-white/70 line-clamp-2">
                          {isJa ? mode.taglineJa : mode.taglineEn}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div
              key="mobile-oobe-2"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.22 }}
              className="space-y-5 py-2"
            >
              <div className="space-y-1">
                <h2 className="text-2xl font-bold tracking-tight [text-wrap:balance]">
                  {isJa ? 'テーマと壁紙' : 'Theme & Wallpaper'}
                </h2>
                <p className="text-xs leading-relaxed text-white/70">
                  {isJa
                    ? '見やすい外観モードと壁紙、アクセントカラーを選べます。'
                    : 'Customize your appearance mode, live wallpaper, and accent color.'}
                </p>
              </div>

              {/* Appearance Dark / Light */}
              <div className="space-y-2">
                <div className="text-xs font-medium text-white/70">
                  {isJa ? '外観モード' : 'Appearance'}
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {(['dark', 'light'] as const).map((mode) => {
                    const active = theme === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          playSound('click');
                          setTheme(mode);
                        }}
                        className={`min-h-[48px] rounded-2xl border px-4 py-2.5 flex items-center justify-center gap-2 text-xs font-semibold transition cursor-pointer ${
                          active
                            ? 'bg-white text-slate-950 border-white shadow-lg'
                            : 'bg-white/10 text-white border-white/15 hover:bg-white/15'
                        }`}
                      >
                        <Icon name={mode === 'dark' ? 'Moon' : 'Sun'} size={15} />
                        <span>
                          {mode === 'dark'
                            ? isJa
                              ? 'ダーク'
                              : 'Dark'
                            : isJa
                            ? 'ライト'
                            : 'Light'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Wallpaper grid */}
              <div className="space-y-2">
                <div className="text-xs font-medium text-white/70">
                  {isJa ? '壁紙プリセット' : 'Wallpaper'}
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {MOBILE_WALLPAPER_CHOICES.map((wp) => {
                    const active = wallpaper === wp.id;
                    return (
                      <button
                        key={wp.id}
                        type="button"
                        onClick={() => {
                          playSound('click');
                          setWallpaper(wp.id);
                        }}
                        className={`relative h-20 rounded-2xl border overflow-hidden text-left p-2.5 flex flex-col justify-end transition cursor-pointer ${
                          active ? 'border-white ring-2 ring-white/50' : 'border-white/20 opacity-85 hover:opacity-100'
                        }`}
                        style={{ background: wp.swatch }}
                      >
                        <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent" />
                        <span className="relative z-10 text-xs font-semibold text-white">
                          {isJa ? wp.labelJa : wp.labelEn}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Accent swatches */}
              <div className="space-y-2">
                <div className="text-xs font-medium text-white/70">
                  {isJa ? 'アクセントカラー' : 'Accent Color'}
                </div>
                <div className="flex items-center justify-between gap-2 bg-black/25 border border-white/15 rounded-2xl p-2.5">
                  {ACCENT_COLOR_PRESETS.slice(0, 6).map((preset) => {
                    const active = accentColor === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          playSound('click');
                          setAccentColor(preset.id as AccentColor);
                        }}
                        title={isJa ? preset.labelJa : preset.label}
                        className={`h-10 w-10 rounded-full flex items-center justify-center transition cursor-pointer ${
                          active ? 'ring-2 ring-white scale-110' : 'opacity-80 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: preset.hex }}
                      >
                        {active && <Icon name="Check" size={15} className="text-slate-950" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          )}

          {step === 3 && (
            <motion.div
              key="mobile-oobe-3"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.22 }}
              className="space-y-5 py-2"
            >
              <div className="space-y-1">
                <h2 className="text-2xl font-bold tracking-tight [text-wrap:balance]">
                  {isJa ? 'プロフィール設定' : 'Your Profile'}
                </h2>
                <p className="text-xs leading-relaxed text-white/70">
                  {isJa
                    ? '名前とアイコンを決めて、すぐに GlassiumOS モバイルを始めましょう。'
                    : 'Choose a display name and avatar to start using GlassiumOS Mobile.'}
                </p>
              </div>

              <div className="flex flex-col items-center gap-3 py-2">
                <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-white/15 backdrop-blur-xl border border-white/25 text-4xl shadow-xl">
                  {avatar}
                </div>
                <div className="grid grid-cols-4 gap-2 w-full max-w-[260px]">
                  {AVATAR_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        playSound('click');
                        setAvatar(em);
                      }}
                      className={`h-11 rounded-2xl text-xl flex items-center justify-center border transition cursor-pointer ${
                        avatar === em
                          ? 'bg-white/25 border-white shadow-md'
                          : 'bg-black/25 border-white/10 hover:bg-white/15'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-white/75 block px-1">
                  {isJa ? '表示名' : 'Display Name'}
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={isJa ? 'ユーザー名を入力' : 'Enter your name'}
                  className="w-full h-12 rounded-2xl bg-black/35 border border-white/20 px-4 text-sm text-white placeholder:text-white/40 outline-none focus:border-white/60"
                />
              </div>

              <div className="rounded-2xl bg-black/25 border border-white/15 p-3.5 text-xs text-white/75 space-y-1">
                <div className="font-semibold text-white">
                  {isJa ? '選択中の設定' : 'Ready to Launch'}
                </div>
                <div>
                  {activeModeMeta.name} · {theme === 'dark' ? (isJa ? 'ダーク' : 'Dark') : isJa ? 'ライト' : 'Light'}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom Sticky Action Area (Thumb Zone) */}
      <div className="relative z-10 px-5 pb-6 pt-3 flex items-center gap-2.5 shrink-0">
        {step > 0 && (
          <button
            type="button"
            onClick={() => {
              playSound('click');
              setStep((s) => Math.max(0, s - 1));
            }}
            className="h-12 min-w-[84px] rounded-2xl bg-white/12 hover:bg-white/20 border border-white/20 px-4 text-sm font-medium text-white transition cursor-pointer active:scale-[0.98]"
          >
            {isJa ? '戻る' : 'Back'}
          </button>
        )}
        {step < totalSteps - 1 ? (
          <button
            type="button"
            onClick={() => {
              playSound('click');
              setStep((s) => Math.min(totalSteps - 1, s + 1));
            }}
            className="flex-1 h-12 rounded-2xl bg-white text-slate-950 font-semibold text-sm flex items-center justify-center gap-1.5 shadow-lg active:scale-[0.98] transition cursor-pointer"
          >
            <span>{step === 0 ? (isJa ? 'はじめる' : 'Get Started') : isJa ? '次へ' : 'Continue'}</span>
            <Icon name="ChevronRight" size={16} />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleComplete}
            className="flex-1 h-12 rounded-2xl bg-white text-slate-950 font-semibold text-sm flex items-center justify-center gap-1.5 shadow-lg active:scale-[0.98] transition cursor-pointer"
          >
            <span>{isJa ? 'GlassiumOS を開始' : 'Start GlassiumOS'}</span>
            <Icon name="Check" size={16} />
          </button>
        )}
      </div>
    </motion.div>
  );
};
