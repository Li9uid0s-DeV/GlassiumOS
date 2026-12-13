import React, { useState, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Icon } from './Icon';
import { soundService } from './soundService';
import { UserProfile, UIStyle, DesignEngine, ACCENT_COLOR_PRESETS } from './types';
import { Theme } from './OSContext';
import { DEFAULT_VECTOR_AVATARS, AvatarRenderer } from './avatarIcons';
import {
  auth,
  googleProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  db,
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
  OperationType,
  handleFirestoreError,
} from './firebaseService';

export interface InitialSetupResult {
  user: UserProfile;
  uiStyle: UIStyle;
  designEngine: DesignEngine;
  theme: Theme;
  accentColor: string;
}

export interface InitialSetupWizardProps {
  onComplete: (result: InitialSetupResult) => void;
  initialUser?: UserProfile | null;
  initialUiStyle?: UIStyle;
  initialDesignEngine?: DesignEngine;
  initialTheme?: Theme;
  initialAccent?: string;
}

const GUEST_STORAGE_KEY = 'glassium_guest_profile_v1';

interface SavedGuestSnapshot {
  user: UserProfile;
  uiStyle: UIStyle;
  designEngine: DesignEngine;
  theme: Theme;
  accentColor: string;
}

function loadSavedGuest(): SavedGuestSnapshot | null {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.user && parsed.user.name) {
      return parsed as SavedGuestSnapshot;
    }
  } catch {
    // ignore
  }
  return null;
}

function saveGuestSnapshot(snapshot: SavedGuestSnapshot) {
  try {
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(snapshot));
    localStorage.setItem('glassium_setup_completed', 'true');
  } catch {
    // ignore storage quota
  }
}

const UI_STYLE_OPTIONS: Array<{
  id: UIStyle;
  title: string;
  sub: string;
  desc: string;
  diagram: (accent: string) => React.ReactNode;
}> = [
  {
    id: 'glassium',
    title: 'GlasispectUI (推奨)',
    sub: '流体ガラス · センタードック',
    desc: '透過・屈折・深度を備えた標準UI。',
    diagram: (accent) => (
      <svg viewBox="0 0 120 72" className="w-full h-14" aria-hidden="true">
        <rect x="2" y="2" width="116" height="68" rx="10" fill="rgba(15,23,42,0.55)" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" />
        <rect x="14" y="10" width="66" height="42" rx="7" fill="rgba(255,255,255,0.12)" stroke={accent} strokeWidth="1.2" />
        <rect x="14" y="10" width="66" height="9" rx="4" fill="rgba(255,255,255,0.14)" />
        <circle cx="72" cy="14.5" r="1.8" fill={accent} />
        <rect x="64" y="22" width="42" height="28" rx="6" fill="rgba(255,255,255,0.08)" stroke="rgba(255,255,255,0.28)" strokeWidth="1" />
        <rect x="24" y="57" width="72" height="9" rx="4.5" fill="rgba(255,255,255,0.2)" />
        <circle cx="38" cy="61.5" r="2.2" fill={accent} />
        <circle cx="48" cy="61.5" r="2.2" fill="rgba(255,255,255,0.65)" />
        <circle cx="58" cy="61.5" r="2.2" fill="rgba(255,255,255,0.65)" />
      </svg>
    ),
  },
  {
    id: 'macos',
    title: 'macOS Liquid Aqua',
    sub: 'トップバー · 信号機ボタン · ドック',
    desc: '上部メニューと信号機ボタンの空間設計。',
    diagram: () => (
      <svg viewBox="0 0 120 72" className="w-full h-14" aria-hidden="true">
        <rect x="2" y="2" width="116" height="68" rx="9" fill="rgba(15,23,42,0.55)" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" />
        <rect x="2" y="2" width="116" height="8" rx="3" fill="rgba(255,255,255,0.18)" />
        <rect x="18" y="15" width="84" height="38" rx="7" fill="rgba(255,255,255,0.11)" stroke="rgba(255,255,255,0.3)" strokeWidth="1.2" />
        <circle cx="25" cy="21" r="2" fill="#f43f5e" />
        <circle cx="32" cy="21" r="2" fill="#f59e0b" />
        <circle cx="39" cy="21" r="2" fill="#10b981" />
        <rect x="20" y="27" width="22" height="23" rx="3" fill="rgba(255,255,255,0.08)" />
        <rect x="28" y="57" width="64" height="10" rx="5" fill="rgba(255,255,255,0.22)" />
      </svg>
    ),
  },
  {
    id: 'one-ui',
    title: 'One UI Comfort',
    sub: '大角丸スクワークル · 下部操作重心',
    desc: '大きな角丸と片手でも届きやすい配置。',
    diagram: (accent) => (
      <svg viewBox="0 0 120 72" className="w-full h-14" aria-hidden="true">
        <rect x="2" y="2" width="116" height="68" rx="14" fill="rgba(15,23,42,0.55)" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" />
        <rect x="12" y="10" width="96" height="44" rx="13" fill="rgba(255,255,255,0.1)" stroke={accent} strokeWidth="1.2" />
        <rect x="22" y="16" width="44" height="6" rx="3" fill="rgba(255,255,255,0.4)" />
        <rect x="20" y="34" width="38" height="14" rx="7" fill="rgba(255,255,255,0.18)" />
        <rect x="62" y="34" width="38" height="14" rx="7" fill={accent} opacity="0.7" />
        <rect x="34" y="58" width="52" height="8" rx="4" fill="rgba(255,255,255,0.2)" />
      </svg>
    ),
  },
  {
    id: 'miui',
    title: 'MIUI Alive / HyperOS',
    sub: '超楕円カード · グロー枠線',
    desc: '光沢ハイライトと滑らかな超楕円ウィンドウ。',
    diagram: (accent) => (
      <svg viewBox="0 0 120 72" className="w-full h-14" aria-hidden="true">
        <rect x="2" y="2" width="116" height="68" rx="12" fill="rgba(15,23,42,0.55)" stroke={accent} strokeWidth="1.2" strokeOpacity="0.55" />
        <rect x="12" y="10" width="46" height="42" rx="11" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.28)" />
        <rect x="64" y="10" width="44" height="20" rx="8" fill={accent} opacity="0.35" />
        <rect x="64" y="34" width="44" height="18" rx="8" fill="rgba(255,255,255,0.12)" />
        <rect x="16" y="58" width="88" height="8" rx="4" fill="rgba(255,255,255,0.22)" />
      </svg>
    ),
  },
  {
    id: 'material3',
    title: 'Material You 3',
    sub: 'トナルパレット · 28px大曲率 · カプセル',
    desc: '色の調和と柔らかなピル型ボタンを統一。',
    diagram: (accent) => (
      <svg viewBox="0 0 120 72" className="w-full h-14" aria-hidden="true">
        <rect x="2" y="2" width="116" height="68" rx="15" fill="rgba(26,21,38,0.8)" stroke="rgba(255,255,255,0.2)" strokeWidth="1.2" />
        <rect x="12" y="11" width="96" height="41" rx="14" fill="rgba(255,255,255,0.1)" />
        <rect x="20" y="18" width="32" height="11" rx="5.5" fill={accent} />
        <rect x="56" y="18" width="42" height="11" rx="5.5" fill="rgba(255,255,255,0.2)" />
        <rect x="20" y="34" width="78" height="12" rx="6" fill="rgba(255,255,255,0.12)" />
        <rect x="18" y="57" width="84" height="9" rx="4.5" fill="rgba(255,255,255,0.18)" />
      </svg>
    ),
  },
  {
    id: 'the-ai',
    title: 'The AI Matrix',
    sub: 'サイバーグリッド · シャープ角 · 等幅',
    desc: 'エッジの効いた構造線とターミナル感。',
    diagram: () => (
      <svg viewBox="0 0 120 72" className="w-full h-14" aria-hidden="true">
        <rect x="2" y="2" width="116" height="68" rx="4" fill="rgba(3,14,10,0.88)" stroke="rgba(16,185,129,0.55)" strokeWidth="1.2" />
        <line x1="2" y1="14" x2="118" y2="14" stroke="rgba(16,185,129,0.3)" strokeWidth="1" />
        <rect x="10" y="19" width="60" height="34" rx="2" fill="rgba(16,185,129,0.08)" stroke="rgba(16,185,129,0.45)" strokeWidth="1" />
        <rect x="76" y="19" width="34" height="34" rx="2" fill="rgba(16,185,129,0.14)" stroke="rgba(16,185,129,0.35)" strokeWidth="1" />
        <rect x="2" y="59" width="116" height="11" rx="2" fill="rgba(16,185,129,0.18)" />
      </svg>
    ),
  },
  {
    id: 'nyan-cat',
    title: 'Nyan Cat Pop',
    sub: 'レインボーグラデーション · アーケード',
    desc: 'カラフルな虹色バーと遊び心のある配色。',
    diagram: () => (
      <svg viewBox="0 0 120 72" className="w-full h-14" aria-hidden="true">
        <defs>
          <linearGradient id="nyanDiagGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#ef4444" />
            <stop offset="25%" stopColor="#f59e0b" />
            <stop offset="50%" stopColor="#10b981" />
            <stop offset="75%" stopColor="#3b82f6" />
            <stop offset="100%" stopColor="#a855f7" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="116" height="68" rx="10" fill="rgba(15,23,42,0.7)" stroke="#f472b6" strokeWidth="1.2" />
        <rect x="14" y="10" width="92" height="42" rx="9" fill="rgba(255,255,255,0.12)" stroke="rgba(244,114,182,0.55)" />
        <rect x="14" y="10" width="92" height="6" rx="3" fill="url(#nyanDiagGrad)" />
        <rect x="14" y="57" width="92" height="9" rx="4.5" fill="url(#nyanDiagGrad)" opacity="0.85" />
      </svg>
    ),
  },
  {
    id: 'meme',
    title: 'Meme / Doge OS',
    sub: 'ゴールデンハイライト · ポップウィンドウ',
    desc: '金色エッジとユニークなアクセント。',
    diagram: () => (
      <svg viewBox="0 0 120 72" className="w-full h-14" aria-hidden="true">
        <rect x="2" y="2" width="116" height="68" rx="10" fill="rgba(24,20,10,0.75)" stroke="#facc15" strokeWidth="1.2" />
        <rect x="15" y="11" width="90" height="40" rx="8" fill="rgba(250,204,21,0.12)" stroke="#fde047" strokeWidth="1.2" />
        <circle cx="32" cy="31" r="9" fill="#facc15" opacity="0.85" />
        <rect x="48" y="23" width="46" height="6" rx="3" fill="rgba(255,255,255,0.55)" />
        <rect x="48" y="34" width="32" height="5" rx="2.5" fill="#fde047" opacity="0.7" />
        <rect x="26" y="57" width="68" height="9" rx="4.5" fill="rgba(250,204,21,0.3)" />
      </svg>
    ),
  },
];

const DESIGN_ENGINE_OPTIONS: Array<{
  id: DesignEngine;
  title: string;
  sub: string;
  swatch: string;
}> = [
  {
    id: 'liquid-glass',
    title: 'Liquid Glass (標準)',
    sub: '高透明・光屈折スペキュラエッジ',
    swatch: 'from-cyan-400/40 via-white/25 to-blue-500/35',
  },
  {
    id: 'frosted-blur',
    title: 'Frosted Blur (すりガラス)',
    sub: '濃密なボカシと高い可読性',
    swatch: 'from-slate-200/35 via-white/20 to-slate-400/30',
  },
  {
    id: 'windows-mica',
    title: 'Windows Mica',
    sub: '背景色を馴染ませる落ち着いた質感',
    swatch: 'from-sky-400/30 via-slate-500/25 to-indigo-500/30',
  },
  {
    id: 'dark-slate',
    title: 'Crisp Dark Slate',
    sub: 'コントラスト重視の低透過パネル',
    swatch: 'from-slate-700/80 via-slate-800/80 to-slate-900/90',
  },
  {
    id: 'cyberpunk-neon',
    title: 'Cyberpunk Neon',
    sub: '鮮烈なネオン発光エッジ',
    swatch: 'from-fuchsia-500/45 via-purple-600/30 to-cyan-400/45',
  },
  {
    id: 'miuix-glass',
    title: 'MIUIX HyperGlass',
    sub: '立体的な環境反射とソフトグラデ',
    swatch: 'from-emerald-400/35 via-teal-500/25 to-sky-400/35',
  },
];

export const InitialSetupWizard: React.FC<InitialSetupWizardProps> = ({
  onComplete,
  initialUser,
  initialUiStyle = 'glassium',
  initialDesignEngine = 'liquid-glass',
  initialTheme = 'dark',
  initialAccent = '#06b6d4',
}) => {
  const savedGuest = useMemo(() => loadSavedGuest(), []);
  const setupAlreadyCompleted = useMemo(() => {
    try {
      return localStorage.getItem('glassium_setup_completed') === 'true';
    } catch {
      return false;
    }
  }, []);

  const [authMode, setAuthMode] = useState<'gateway' | 'email-signin' | 'email-signup' | 'wizard'>('gateway');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [isAuthenticating, setIsAuthenticating] = useState(false);

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [name, setName] = useState(initialUser?.name || savedGuest?.user.name || 'Glassium User');
  const [selectedAvatar, setSelectedAvatar] = useState(
    initialUser?.avatar || savedGuest?.user.avatar || DEFAULT_VECTOR_AVATARS[0].id
  );
  const [chosenUiStyle, setChosenUiStyle] = useState<UIStyle>(savedGuest?.uiStyle || initialUiStyle);
  const [chosenDesignEngine, setChosenDesignEngine] = useState<DesignEngine>(
    savedGuest?.designEngine || initialDesignEngine
  );
  const [chosenTheme, setChosenTheme] = useState<Theme>(savedGuest?.theme || initialTheme);
  const [chosenAccent, setChosenAccent] = useState<string>(savedGuest?.accentColor || initialAccent);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const previewAccentHex = useMemo(() => {
    if (chosenAccent.startsWith('#')) return chosenAccent;
    const found = ACCENT_COLOR_PRESETS.find((p) => p.id === chosenAccent);
    return found?.hex || '#06b6d4';
  }, [chosenAccent]);

  const activeStyleMeta = useMemo(
    () => UI_STYLE_OPTIONS.find((s) => s.id === chosenUiStyle) || UI_STYLE_OPTIONS[0],
    [chosenUiStyle]
  );

  const activeEngineMeta = useMemo(
    () => DESIGN_ENGINE_OPTIONS.find((d) => d.id === chosenDesignEngine) || DESIGN_ENGINE_OPTIONS[0],
    [chosenDesignEngine]
  );

  const proceedWithUser = async (_profile: UserProfile, isGuest: boolean) => {
    if (!isGuest && auth.currentUser) {
      const userPath = `users/${auth.currentUser.uid}`;
      try {
        const userRef = doc(db, 'users', auth.currentUser.uid);
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          const data = snap.data();
          if (data.profile && data.settings) {
            onComplete({
              user: data.profile as UserProfile,
              uiStyle: (data.settings.uiStyle as UIStyle) || initialUiStyle,
              designEngine: (data.settings.designEngine as DesignEngine) || initialDesignEngine,
              theme: (data.settings.theme as Theme) || initialTheme,
              accentColor: (data.settings.accentColor as string) || initialAccent,
            });
            return;
          }
        }
      } catch (err) {
        console.warn('Firestore user profile lookup fallback:', err);
      }
      void userPath;
    }
    setAuthMode('wizard');
  };

  const handleGoogleLogin = async () => {
    setIsAuthenticating(true);
    setAuthError('');
    try {
      const res = await signInWithPopup(auth, googleProvider);
      const profile: UserProfile = {
        name: res.user.displayName || 'Google User',
        avatar: res.user.photoURL || DEFAULT_VECTOR_AVATARS[0].id,
        createdAt: Date.now(),
      };
      setName(profile.name);
      setSelectedAvatar(profile.avatar);
      await proceedWithUser(profile, false);
    } catch (err: unknown) {
      setAuthError((err as Error).message || 'Google ログインに失敗しました');
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsAuthenticating(true);
    setAuthError('');
    try {
      if (authMode === 'email-signup') {
        await createUserWithEmailAndPassword(auth, email, password);
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
      const profile: UserProfile = {
        name: email.split('@')[0] || 'Email User',
        avatar: DEFAULT_VECTOR_AVATARS[0].id,
        createdAt: Date.now(),
      };
      setName(profile.name);
      await proceedWithUser(profile, false);
    } catch (err: unknown) {
      setAuthError((err as Error).message || '認証エラーが発生しました');
    } finally {
      setIsAuthenticating(false);
    }
  };

  // Guest login: restore saved guest session directly without restarting setup when already configured
  const handleGuestLogin = () => {
    soundService.playOpen();
    if (savedGuest) {
      localStorage.setItem('glassium_setup_completed', 'true');
      onComplete({
        user: savedGuest.user,
        uiStyle: savedGuest.uiStyle,
        designEngine: savedGuest.designEngine || initialDesignEngine,
        theme: savedGuest.theme,
        accentColor: savedGuest.accentColor,
      });
      return;
    }
    if (setupAlreadyCompleted && initialUser) {
      const result: InitialSetupResult = {
        user: initialUser,
        uiStyle: chosenUiStyle,
        designEngine: chosenDesignEngine,
        theme: chosenTheme,
        accentColor: chosenAccent,
      };
      saveGuestSnapshot(result);
      onComplete(result);
      return;
    }
    // First-time Guest: enter wizard cleanly with Guest default name (and Skip button ready!)
    setName('Glassium Guest');
    setAuthMode('wizard');
  };

  const handleCustomAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result;
      if (typeof result === 'string') {
        setSelectedAvatar(result);
        soundService.playOpen();
      }
    };
    reader.readAsDataURL(file);
  };

  const completeWithProfile = async (profileName: string) => {
    soundService.playOpen();
    const finalProfile: UserProfile = {
      name: (profileName.trim() || 'Glassium User').slice(0, 80),
      avatar: selectedAvatar,
      createdAt: initialUser?.createdAt || Date.now(),
    };

    const finalResult: InitialSetupResult = {
      user: finalProfile,
      uiStyle: chosenUiStyle,
      designEngine: chosenDesignEngine,
      theme: chosenTheme,
      accentColor: chosenAccent,
    };

    if (!auth.currentUser) {
      saveGuestSnapshot(finalResult);
    } else {
      const path = `users/${auth.currentUser.uid}`;
      try {
        await setDoc(doc(db, 'users', auth.currentUser.uid), {
          profile: finalProfile,
          settings: {
            uiStyle: chosenUiStyle,
            designEngine: chosenDesignEngine,
            theme: chosenTheme,
            accentColor: chosenAccent,
          },
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.WRITE, path);
        } catch {
          // continue into desktop even if cloud save fails
        }
      }
    }

    localStorage.setItem('glassium_setup_completed', 'true');
    onComplete(finalResult);
  };

  const handleFinish = async () => {
    await completeWithProfile(name);
  };

  const handleSkipSetup = async () => {
    await completeWithProfile(name || 'Glassium Guest');
  };

  const isCustomImageAvatar = selectedAvatar.startsWith('data:') || selectedAvatar.startsWith('http');
  const isWizardView = authMode === 'wizard';

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-3 sm:p-6 select-none overflow-y-auto">
      {/* Backdrop overlay preserving live wallpaper behind the setup shell */}
      <div className="fixed inset-0 bg-slate-950/45 backdrop-blur-md pointer-events-none" />

      <input
        type="file"
        ref={fileInputRef}
        accept="image/*"
        onChange={handleCustomAvatarUpload}
        className="hidden"
      />

      {/* Responsive Container: compact for gateway/email, side-by-side with Large Live Preview for wizard */}
      <motion.div
        layout
        initial={{ opacity: 0, scale: 0.96, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className={`relative z-10 w-full rounded-3xl bg-slate-900/80 backdrop-blur-2xl border border-white/20 shadow-[0_28px_80px_rgba(0,0,0,0.65)] text-white overflow-hidden ${
          isWizardView ? 'max-w-5xl grid grid-cols-1 lg:grid-cols-[430px_1fr]' : 'max-w-[440px]'
        }`}
      >
        {/* LEFT / MAIN PANEL: Auth Gateway or Wizard Steps */}
        <div className={`p-6 sm:p-7 flex flex-col justify-between ${isWizardView ? 'border-b lg:border-b-0 lg:border-r border-white/10' : ''}`}>
          {authMode === 'gateway' && (
            <div className="space-y-6 text-center">
              <div>
                <div className="text-[11px] font-mono tracking-widest uppercase text-cyan-300 font-bold mb-1">
                  GLASSIUM OS 5
                </div>
                <h1 className="text-xl font-black tracking-tight text-white">次世代クラウドWebOSへようこそ</h1>
                <p className="text-xs text-white/65 mt-1">アカウントを選択してデスクトップを開始</p>
              </div>

              {authError && (
                <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-500/30 text-rose-200 text-xs">{authError}</div>
              )}

              <div className="space-y-3">
                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  disabled={isAuthenticating}
                  className="w-full py-3 px-4 rounded-2xl bg-white hover:bg-slate-100 text-slate-950 font-bold text-xs shadow-lg transition flex items-center justify-center gap-2.5 cursor-pointer"
                >
                  <span className="material-symbols-rounded text-[18px] text-blue-600">language</span>
                  <span>Google アカウントで続ける</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAuthError('');
                    setAuthMode('email-signin');
                  }}
                  className="w-full py-3 px-4 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs border border-white/15 transition flex items-center justify-center gap-2.5 cursor-pointer"
                >
                  <span className="material-symbols-rounded text-[18px] text-cyan-300">mail</span>
                  <span>メールアドレスでログイン</span>
                </button>

                <button
                  type="button"
                  onClick={handleGuestLogin}
                  className="w-full py-3 px-4 rounded-2xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-100 font-bold text-xs border border-cyan-400/35 transition flex items-center justify-center gap-2.5 cursor-pointer"
                >
                  <span className="material-symbols-rounded text-[18px] text-cyan-300">person</span>
                  <span>
                    {savedGuest
                      ? `ゲストとして再開 (${savedGuest.user.name})`
                      : 'ゲストとして続ける'}
                  </span>
                </button>
              </div>

              {(savedGuest || setupAlreadyCompleted) && (
                <div className="pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setAuthMode('wizard')}
                    className="text-xs text-white/55 hover:text-white transition cursor-pointer"
                  >
                    初期設定をやり直す
                  </button>
                </div>
              )}
            </div>
          )}

          {(authMode === 'email-signin' || authMode === 'email-signup') && (
            <form onSubmit={handleEmailAuth} className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div className="font-bold text-sm">
                  {authMode === 'email-signin' ? 'Email Sign In' : 'Create Account'}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAuthError('');
                    setAuthMode('gateway');
                  }}
                  className="text-xs text-white/60 hover:text-white cursor-pointer"
                >
                  戻る
                </button>
              </div>

              {authError && (
                <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-500/30 text-rose-200 text-xs">{authError}</div>
              )}

              <div>
                <label className="block text-xs font-bold text-white/80 mb-1">Email Address</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full px-4 py-2.5 rounded-xl bg-black/50 border border-white/20 text-white text-xs outline-none focus:border-cyan-400"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-white/80 mb-1">Password</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-2.5 rounded-xl bg-black/50 border border-white/20 text-white text-xs outline-none focus:border-cyan-400"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={isAuthenticating}
                className="w-full py-3 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-xs shadow-lg transition cursor-pointer mt-2"
              >
                {authMode === 'email-signin' ? 'Sign In' : 'Sign Up & Continue'}
              </button>

              <div className="text-center pt-2">
                <button
                  type="button"
                  onClick={() => setAuthMode(authMode === 'email-signin' ? 'email-signup' : 'email-signin')}
                  className="text-xs text-cyan-300 hover:underline cursor-pointer"
                >
                  {authMode === 'email-signin' ? 'アカウントをお持ちでない場合は新規登録' : 'すでにアカウントをお持ちの場合はサインイン'}
                </button>
              </div>
            </form>
          )}

          {isWizardView && (
            <div className="flex flex-col h-full">
              {/* Wizard Header with Stepper & Skip Button */}
              <div className="flex items-center justify-between border-b border-white/10 pb-4 mb-5 gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl flex items-center justify-center bg-cyan-400 text-slate-950 font-bold shrink-0">
                    <span className="material-symbols-rounded text-[18px]">tune</span>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-mono tracking-wider text-cyan-300 font-bold">
                      Step {step} / 4 · スリープ無効中
                    </div>
                    <h2 className="text-sm font-bold truncate">
                      {step === 1 && 'プロフィール・アイコン設定'}
                      {step === 2 && 'UIスタイル選択 (略図プレビュー)'}
                      {step === 3 && 'UIデザイン・テーマ選択'}
                      {step === 4 && 'セットアップ完了'}
                    </h2>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSkipSetup}
                  className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white/85 hover:text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1"
                >
                  <span>スキップ</span>
                  <span className="material-symbols-rounded text-[14px]">skip_next</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 mb-4">
                {[1, 2, 3, 4].map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStep(s as 1 | 2 | 3 | 4)}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      step === s ? 'flex-1 bg-cyan-400' : s < step ? 'w-6 bg-cyan-400/50' : 'w-6 bg-white/15'
                    }`}
                    aria-label={`Step ${s}`}
                  />
                ))}
              </div>

              <div className="flex-1 flex flex-col justify-between">
                <AnimatePresence mode="wait">
                  {step === 1 && (
                    <motion.div
                      key="step1"
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 8 }}
                      className="space-y-4"
                    >
                      <div>
                        <label className="block text-xs font-bold text-white/80 mb-1.5">ユーザー名</label>
                        <input
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="お名前を入力..."
                          className="w-full px-4 py-2.5 rounded-xl bg-black/45 border border-white/20 text-white text-xs outline-none focus:border-cyan-400"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-white/80 mb-2">アバターアイコン</label>
                        <div className="flex items-center gap-3.5 p-3 rounded-2xl bg-white/[0.04] border border-white/10 mb-3">
                          <div className="w-14 h-14 rounded-2xl overflow-hidden border border-white/25 bg-black/40 flex items-center justify-center shrink-0">
                            <AvatarRenderer avatar={selectedAvatar} size={56} />
                          </div>
                          <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="px-3.5 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-xs transition cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                            >
                              <span className="material-symbols-rounded text-[16px]">upload</span>
                              <span>画像をアップロード</span>
                            </button>
                            {isCustomImageAvatar ? (
                              <button
                                type="button"
                                onClick={() => setSelectedAvatar(DEFAULT_VECTOR_AVATARS[0].id)}
                                className="text-[11px] text-white/60 hover:text-white text-left cursor-pointer"
                              >
                                デフォルトアイコンに戻す
                              </button>
                            ) : (
                              <span className="text-[11px] text-white/55">PNG / JPG / WebP に対応</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 overflow-x-auto py-1">
                          {DEFAULT_VECTOR_AVATARS.map((av) => (
                            <button
                              key={av.id}
                              type="button"
                              onClick={() => setSelectedAvatar(av.id)}
                              className={`w-10 h-10 rounded-xl p-1 border transition shrink-0 cursor-pointer ${
                                selectedAvatar === av.id
                                  ? 'border-cyan-400 bg-white/20'
                                  : 'border-white/10 bg-white/5 hover:bg-white/10'
                              }`}
                            >
                              {av.svg}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-3">
                        <button
                          type="button"
                          onClick={handleSkipSetup}
                          className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium cursor-pointer whitespace-nowrap"
                        >
                          スキップして開始
                        </button>
                        <button
                          type="button"
                          onClick={() => setStep(2)}
                          className="px-5 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-xs transition cursor-pointer flex items-center gap-1 whitespace-nowrap"
                        >
                          <span>次へ</span>
                          <Icon name="ArrowRight" size={13} />
                        </button>
                      </div>
                    </motion.div>
                  )}

                  {step === 2 && (
                    <motion.div
                      key="step2"
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 8 }}
                      className="space-y-3"
                    >
                      <div className="grid grid-cols-2 gap-2 max-h-[340px] overflow-y-auto pr-1">
                        {UI_STYLE_OPTIONS.map((opt) => {
                          const active = chosenUiStyle === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                soundService.playClick();
                                setChosenUiStyle(opt.id);
                              }}
                              className={`p-2.5 rounded-2xl border text-left transition cursor-pointer flex flex-col gap-1.5 ${
                                active
                                  ? 'bg-cyan-500/20 border-cyan-400 shadow-lg'
                                  : 'bg-white/[0.04] border-white/10 hover:bg-white/10'
                              }`}
                            >
                              <div className="w-full overflow-hidden rounded-lg bg-black/30 p-1">
                                {opt.diagram(previewAccentHex)}
                              </div>
                              <div className="font-bold text-xs text-white truncate">{opt.title}</div>
                              <div className="text-[10px] text-white/60 truncate">{opt.sub}</div>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex justify-between pt-2">
                        <button
                          type="button"
                          onClick={() => setStep(1)}
                          className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs cursor-pointer"
                        >
                          戻る
                        </button>
                        <button
                          type="button"
                          onClick={() => setStep(3)}
                          className="px-5 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-xs cursor-pointer"
                        >
                          次へ
                        </button>
                      </div>
                    </motion.div>
                  )}

                  {step === 3 && (
                    <motion.div
                      key="step3"
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 8 }}
                      className="space-y-4"
                    >
                      <div>
                        <label className="block text-xs font-bold text-white/80 mb-2">
                          UIデザイン (質感エンジン)
                        </label>
                        <div className="grid grid-cols-2 gap-2 max-h-[190px] overflow-y-auto pr-1">
                          {DESIGN_ENGINE_OPTIONS.map((eng) => {
                            const active = chosenDesignEngine === eng.id;
                            return (
                              <button
                                key={eng.id}
                                type="button"
                                onClick={() => {
                                  soundService.playClick();
                                  setChosenDesignEngine(eng.id);
                                }}
                                className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex items-center gap-2.5 ${
                                  active
                                    ? 'bg-cyan-500/20 border-cyan-400 text-white'
                                    : 'bg-white/[0.04] border-white/10 text-white/75 hover:bg-white/10'
                                }`}
                              >
                                <span className={`w-7 h-7 rounded-lg bg-gradient-to-br ${eng.swatch} border border-white/25 shrink-0`} />
                                <div className="min-w-0">
                                  <div className="text-[11px] font-bold truncate">{eng.title}</div>
                                  <div className="text-[10px] text-white/55 truncate">{eng.sub}</div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-white/80 mb-1.5">テーマモード</label>
                        <div className="grid grid-cols-2 gap-2">
                          {[
                            { id: 'dark' as const, label: 'ディープダーク', icon: 'dark_mode' },
                            { id: 'light' as const, label: 'スノーライト', icon: 'light_mode' },
                          ].map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => setChosenTheme(t.id)}
                              className={`py-2 px-3 rounded-xl border text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 ${
                                chosenTheme === t.id
                                  ? 'bg-cyan-500/25 border-cyan-400 text-white'
                                  : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10'
                              }`}
                            >
                              <span className="material-symbols-rounded text-[15px]">{t.icon}</span>
                              <span>{t.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-white/80 mb-1.5">アクセントカラー</label>
                        <div className="flex flex-wrap items-center gap-2">
                          {ACCENT_COLOR_PRESETS.map((ac) => {
                            const active = chosenAccent === ac.id || chosenAccent === ac.hex;
                            return (
                              <button
                                key={ac.id}
                                type="button"
                                onClick={() => setChosenAccent(ac.id)}
                                title={ac.labelJa}
                                className={`w-7 h-7 rounded-full border-2 transition cursor-pointer ${
                                  active ? 'border-white scale-110 shadow-md' : 'border-white/20 opacity-80 hover:opacity-100'
                                }`}
                                style={{ backgroundColor: ac.hex }}
                              />
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex justify-between pt-2">
                        <button
                          type="button"
                          onClick={() => setStep(2)}
                          className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs cursor-pointer"
                        >
                          戻る
                        </button>
                        <button
                          type="button"
                          onClick={() => setStep(4)}
                          className="px-5 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-xs cursor-pointer"
                        >
                          次へ
                        </button>
                      </div>
                    </motion.div>
                  )}

                  {step === 4 && (
                    <motion.div
                      key="step4"
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 8 }}
                      className="space-y-4 text-center py-2"
                    >
                      <div className="w-16 h-16 rounded-2xl overflow-hidden border-2 border-cyan-400/70 mx-auto shadow-lg">
                        <AvatarRenderer avatar={selectedAvatar} size={64} />
                      </div>
                      <div>
                        <h3 className="font-bold text-base text-white">{name || 'Glassium User'} · 準備完了</h3>
                        <p className="text-xs text-white/65 mt-1">
                          {activeStyleMeta.title} · {activeEngineMeta.title}
                        </p>
                      </div>

                      <div className="space-y-2 pt-1">
                        <button
                          type="button"
                          onClick={handleFinish}
                          className="w-full py-3.5 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-sm shadow-[0_10px_28px_rgba(34,211,238,0.4)] transition cursor-pointer"
                        >
                          GlassiumOS を開始する
                        </button>
                        <button
                          type="button"
                          onClick={() => setStep(3)}
                          className="w-full py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs text-white/75 cursor-pointer"
                        >
                          設定を調整する
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT PANEL: LARGE REAL-TIME LIVE PREVIEW BESIDE THE SETUP MODAL */}
        {isWizardView && (
          <div className="hidden lg:flex flex-col p-6 bg-black/25 justify-between gap-4">
            <div className="flex items-center justify-between text-xs text-white/70">
              <span className="font-semibold flex items-center gap-1.5">
                <span className="material-symbols-rounded text-[16px] text-cyan-300">desktop_windows</span>
                リアルタイムデスクトッププレビュー
              </span>
              <span className="text-[11px] text-white/55">
                {activeStyleMeta.title} · {activeEngineMeta.title}
              </span>
            </div>

            {/* Interactive Scaled Live OS Viewport Preview */}
            <div
              data-theme={chosenTheme}
              data-ui-style={chosenUiStyle}
              data-design-engine={chosenDesignEngine}
              data-accent={chosenAccent}
              style={
                {
                  '--os-accent': previewAccentHex,
                  '--os-accent-rgb': '6, 182, 212',
                } as React.CSSProperties
              }
              className={`relative flex-1 min-h-[380px] rounded-2xl overflow-hidden border border-white/15 shadow-2xl flex flex-col justify-between p-4 engine-${chosenDesignEngine}`}
            >
              {/* Simulated Wallpaper reacting to Theme & Accent */}
              <div
                className="absolute inset-0 transition-all duration-300"
                style={{
                  background:
                    chosenTheme === 'light'
                      ? `radial-gradient(circle at 22% 25%, ${previewAccentHex}38 0%, #e2e8f0 48%, #f8fafc 100%)`
                      : `radial-gradient(circle at 22% 25%, ${previewAccentHex}44 0%, #0f172a 52%, #020617 100%)`,
                }}
              />

              {/* Top Menu Bar (macOS / Glassium top strip) */}
              <div
                className={`relative z-10 flex items-center justify-between px-3 py-1.5 rounded-xl text-[11px] backdrop-blur-xl border ${
                  chosenTheme === 'light'
                    ? 'bg-white/60 border-slate-900/10 text-slate-800'
                    : 'bg-black/35 border-white/10 text-white/90'
                }`}
              >
                <div className="flex items-center gap-2 font-bold">
                  <span className="material-symbols-rounded text-[14px]" style={{ color: previewAccentHex }}>
                    blur_on
                  </span>
                  <span>GlassiumOS 5</span>
                </div>
                <div className="flex items-center gap-2.5 text-[10px] opacity-80">
                  <span>{chosenTheme === 'light' ? 'Light' : 'Dark'}</span>
                  <span>12:00</span>
                </div>
              </div>

              {/* Center Live Window + Greeting Card */}
              <div className="relative z-10 my-auto grid grid-cols-5 gap-3 items-center">
                <div
                  className={`liquid-glass-window col-span-3 p-3.5 border transition-all duration-300 ${
                    chosenTheme === 'light'
                      ? 'bg-white/75 border-slate-900/10 text-slate-900'
                      : 'bg-slate-900/65 border-white/20 text-white'
                  }`}
                >
                  {/* Adaptive Window Titlebar */}
                  <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-current/10">
                    {chosenUiStyle === 'macos' ? (
                      <div className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                      </div>
                    ) : (
                      <span className="text-[11px] font-bold">Glasispect Window</span>
                    )}
                    <div className="flex items-center gap-1 opacity-60">
                      <span className="material-symbols-rounded text-[13px]">remove</span>
                      <span className="material-symbols-rounded text-[13px]">crop_square</span>
                      <span className="material-symbols-rounded text-[13px]">close</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 mb-3">
                    <div className="w-9 h-9 rounded-full overflow-hidden border border-white/25 shrink-0">
                      <AvatarRenderer avatar={selectedAvatar} size={36} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">こんにちは、{name || 'User'}</div>
                      <div className="text-[10px] opacity-65 truncate">{activeStyleMeta.title}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div
                      className="px-3 py-1.5 rounded-lg text-[10px] font-bold text-slate-950"
                      style={{ backgroundColor: previewAccentHex }}
                    >
                      プライマリボタン
                    </div>
                    <div className="px-3 py-1.5 rounded-lg text-[10px] font-medium bg-current/10">
                      サブ操作
                    </div>
                  </div>
                </div>

                {/* Live Schematic Preview Card */}
                <div
                  className={`liquid-glass-card col-span-2 p-3 rounded-2xl border backdrop-blur-xl ${
                    chosenTheme === 'light'
                      ? 'bg-white/65 border-slate-900/10 text-slate-900'
                      : 'bg-slate-900/60 border-white/15 text-white'
                  }`}
                >
                  <div className="text-[10px] font-bold opacity-70 mb-1.5">UI構成の略図</div>
                  {activeStyleMeta.diagram(previewAccentHex)}
                  <div className="text-[10px] opacity-75 mt-1.5 leading-snug">{activeStyleMeta.desc}</div>
                </div>
              </div>

              {/* Bottom Adaptive Dock / Taskbar */}
              <div
                className={`liquid-glass-taskbar relative z-10 mx-auto px-4 py-2 rounded-2xl border flex items-center gap-3 backdrop-blur-2xl ${
                  chosenTheme === 'light'
                    ? 'bg-white/75 border-slate-900/15 text-slate-800'
                    : 'bg-black/45 border-white/15 text-white'
                }`}
              >
                {['language', 'music_note', 'stadia_controller', 'folder', 'settings'].map((ico, idx) => (
                  <div
                    key={ico}
                    className="w-7 h-7 rounded-xl flex items-center justify-center transition"
                    style={idx === 0 ? { backgroundColor: `${previewAccentHex}33`, color: previewAccentHex } : undefined}
                  >
                    <span className="material-symbols-rounded text-[16px]">{ico}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="text-[11px] text-white/50 flex items-center justify-between">
              <span>設定はいつでも「Settings」アプリから変更できます</span>
              <span>{chosenTheme === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
};
