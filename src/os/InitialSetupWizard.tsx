import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Icon } from './Icon';
import { soundService } from './soundService';
import { UserProfile, UIStyle } from './types';
import { Theme } from './OSContext';
import { DEFAULT_VECTOR_AVATARS } from './avatarIcons';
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
  theme: Theme;
  accentColor: string;
}

export interface InitialSetupWizardProps {
  onComplete: (result: InitialSetupResult) => void;
  initialUser?: UserProfile | null;
  initialUiStyle?: UIStyle;
  initialTheme?: Theme;
  initialAccent?: string;
}

const UI_STYLE_OPTIONS: Array<{
  id: UIStyle;
  title: string;
  sub: string;
  desc: string;
}> = [
  {
    id: 'glassium',
    title: 'GlasispectUI (推奨)',
    sub: 'Zero Border Line · 流体ガラス',
    desc: '光学的透過・屈折と深度効果を備えた GlassiumOS 5 標準の近未来UIスタイル。',
  },
  {
    id: 'macos',
    title: 'macOS Liquid Aqua',
    sub: 'Human Interface Guidelines',
    desc: 'フロストすりガラスと3色ウィンドウボタンによる洗練された空間UI。',
  },
  {
    id: 'one-ui',
    title: 'One UI Comfort',
    sub: 'Reachability Curve',
    desc: '指の届きやすい配置と滑らかなスクワークル形状を備えた快適レイアウト。',
  },
  {
    id: 'miui',
    title: 'MIUI Alive / HyperOS',
    sub: 'Alive Aesthetics',
    desc: '超楕円カードとリアルな光沢を備えた躍動感のあるビジュアルスタイル。',
  },
];

export const InitialSetupWizard: React.FC<InitialSetupWizardProps> = ({
  onComplete,
  initialUser,
  initialUiStyle = 'glassium',
  initialTheme = 'dark',
  initialAccent = '#06b6d4',
}) => {
  const [authMode, setAuthMode] = useState<'gateway' | 'email-signin' | 'email-signup' | 'wizard'>('gateway');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [isAuthenticating, setIsAuthenticating] = useState(false);

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [name, setName] = useState(initialUser?.name || 'Glassium User');
  const [selectedAvatar, setSelectedAvatar] = useState(initialUser?.avatar || DEFAULT_VECTOR_AVATARS[0].id);
  const [chosenUiStyle, setChosenUiStyle] = useState<UIStyle>(initialUiStyle);
  const [chosenTheme, setChosenTheme] = useState<Theme>(initialTheme);
  const [chosenAccent] = useState<string>(initialAccent);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
    // Guest or first-time login -> 4-step initial setup wizard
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

  const handleGuestLogin = () => {
    soundService.playOpen();
    const profile: UserProfile = {
      name: 'Glassium Guest',
      avatar: DEFAULT_VECTOR_AVATARS[0].id,
      createdAt: Date.now(),
    };
    setName(profile.name);
    setAuthMode('wizard');
  };

  const handleCustomAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      setSelectedAvatar(event.target?.result as string);
      soundService.playOpen();
    };
    reader.readAsDataURL(file);
  };

  const handleFinish = async () => {
    soundService.playOpen();
    const finalProfile: UserProfile = {
      name: (name.trim() || 'Glassium User').slice(0, 80),
      avatar: selectedAvatar,
      createdAt: Date.now(),
    };

    const finalResult: InitialSetupResult = {
      user: finalProfile,
      uiStyle: chosenUiStyle,
      theme: chosenTheme,
      accentColor: chosenAccent,
    };

    if (auth.currentUser) {
      const path = `users/${auth.currentUser.uid}`;
      try {
        await setDoc(doc(db, 'users', auth.currentUser.uid), {
          profile: finalProfile,
          settings: { uiStyle: chosenUiStyle, theme: chosenTheme, accentColor: chosenAccent },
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

    onComplete(finalResult);
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 select-none overflow-y-auto">
      {/* Translucent overlay preserving live desktop wallpaper behind the floating card */}
      <div className="fixed inset-0 bg-slate-950/35 backdrop-blur-md pointer-events-none" />

      <input type="file" ref={fileInputRef} accept="image/*" onChange={handleCustomAvatarUpload} className="hidden" />

      {/* Centered Compact Floating Glassmorphism Card (~440px) */}
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 18 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 w-full max-w-[440px] rounded-3xl bg-slate-900/75 backdrop-blur-2xl border border-white/25 shadow-[0_28px_80px_rgba(0,0,0,0.65)] text-white overflow-hidden p-6 sm:p-7"
      >
        {authMode === 'gateway' && (
          <div className="space-y-6 text-center">
            <div>
              <div className="text-[10px] font-mono tracking-widest uppercase text-cyan-300 font-bold mb-1">
                GLASSIUM OS 5
              </div>
              <h1 className="text-xl font-black tracking-tight text-white">次世代クラウドWebOSへようこそ</h1>
              <p className="text-xs text-white/65 mt-1">サインインまたはゲストモードでスタート</p>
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
                <Icon name="Globe" size={16} className="text-blue-600" />
                <span>Continue with Google (Gmail)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setAuthError('');
                  setAuthMode('email-signin');
                }}
                className="w-full py-3 px-4 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs border border-white/15 transition flex items-center justify-center gap-2.5 cursor-pointer"
              >
                <Icon name="Key" size={16} className="text-cyan-300" />
                <span>Continue with Email</span>
              </button>

              <button
                type="button"
                onClick={handleGuestLogin}
                className="w-full py-3 px-4 rounded-2xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 font-bold text-xs border border-cyan-400/35 transition flex items-center justify-center gap-2.5 cursor-pointer"
              >
                <Icon name="User" size={16} className="text-cyan-300" />
                <span>Continue as Guest</span>
              </button>
            </div>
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

        {authMode === 'wizard' && (
          <div>
            <div className="flex items-center justify-between border-b border-white/10 pb-4 mb-5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl flex items-center justify-center bg-cyan-400 text-slate-950 font-bold">
                  <Icon name="Sparkles" size={16} />
                </div>
                <div>
                  <div className="text-[10px] font-mono tracking-widest text-cyan-300 font-bold">SETUP WIZARD</div>
                  <h2 className="text-sm font-bold">
                    {step === 1 && 'プロフィール設定'}
                    {step === 2 && 'UIスタイル選択'}
                    {step === 3 && 'テーマ選択'}
                    {step === 4 && '準備完了'}
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4].map((s) => (
                  <div key={s} className={`h-1.5 rounded-full transition-all ${step === s ? 'w-5 bg-cyan-400' : 'w-1.5 bg-white/20'}`} />
                ))}
              </div>
            </div>

            <AnimatePresence mode="wait">
              {step === 1 && (
                <div key="step1" className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-white/80 mb-1.5">ユーザー名</label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-xl bg-black/45 border border-white/20 text-white text-xs outline-none focus:border-cyan-400"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-white/80 mb-1.5">アバターアイコン</label>
                    <div className="flex items-center gap-2 overflow-x-auto py-1">
                      {DEFAULT_VECTOR_AVATARS.map((av) => (
                        <button
                          key={av.id}
                          type="button"
                          onClick={() => setSelectedAvatar(av.id)}
                          className={`w-10 h-10 rounded-xl p-1 border transition shrink-0 cursor-pointer ${
                            selectedAvatar === av.id ? 'border-cyan-400 bg-white/20' : 'border-white/10 bg-white/5'
                          }`}
                        >
                          {av.svg}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="px-5 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-xs transition cursor-pointer flex items-center gap-1"
                    >
                      <span>次へ</span>
                      <Icon name="ArrowRight" size={13} />
                    </button>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div key="step2" className="space-y-3">
                  <div className="grid grid-cols-1 gap-2">
                    {UI_STYLE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setChosenUiStyle(opt.id)}
                        className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                          chosenUiStyle === opt.id ? 'bg-cyan-500/20 border-cyan-400' : 'bg-white/5 border-white/10 hover:bg-white/10'
                        }`}
                      >
                        <div className="font-bold text-xs">{opt.title}</div>
                        <div className="text-[10px] text-white/60">{opt.sub}</div>
                      </button>
                    ))}
                  </div>

                  <div className="flex justify-between pt-2">
                    <button type="button" onClick={() => setStep(1)} className="px-4 py-2 rounded-xl bg-white/10 text-xs cursor-pointer">
                      戻る
                    </button>
                    <button type="button" onClick={() => setStep(3)} className="px-5 py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-black text-xs cursor-pointer">
                      次へ
                    </button>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div key="step3" className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-white/80 mb-2">テーマモード</label>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { id: 'dark' as const, label: 'ディープダーク' },
                        { id: 'light' as const, label: 'スノーライト' },
                      ].map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setChosenTheme(t.id)}
                          className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition cursor-pointer ${
                            chosenTheme === t.id ? 'bg-cyan-500/25 border-cyan-400 text-white' : 'bg-white/5 border-white/10 text-white/70'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex justify-between pt-2">
                    <button type="button" onClick={() => setStep(2)} className="px-4 py-2 rounded-xl bg-white/10 text-xs cursor-pointer">
                      戻る
                    </button>
                    <button type="button" onClick={() => setStep(4)} className="px-5 py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-black text-xs cursor-pointer">
                      次へ
                    </button>
                  </div>
                </div>
              )}

              {step === 4 && (
                <div key="step4" className="space-y-5 text-center py-2">
                  <div className="w-14 h-14 rounded-2xl bg-cyan-400 text-slate-950 flex items-center justify-center mx-auto shadow-lg">
                    <Icon name="Check" size={28} />
                  </div>
                  <div>
                    <h3 className="font-bold text-base text-white">セットアップ完了</h3>
                    <p className="text-xs text-white/65 mt-1">GlassiumOS 5 のすべての機能をご利用いただけます。</p>
                  </div>

                  {/* High-contrast start button */}
                  <button
                    type="button"
                    onClick={handleFinish}
                    className="w-full py-3.5 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-sm shadow-[0_10px_28px_rgba(34,211,238,0.45)] transition cursor-pointer"
                  >
                    GlassiumOS を開始する
                  </button>
                </div>
              )}
            </AnimatePresence>
          </div>
        )}
      </motion.div>
    </div>
  );
};
