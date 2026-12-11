import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Icon } from './Icon';
import { soundService } from './soundService';
import { UserProfile, UIStyle, Theme } from './types';
import { DEFAULT_VECTOR_AVATARS } from './avatarIcons';
import { auth, googleProvider, signInWithPopup, signInWithEmailAndPassword, createUserWithEmailAndPassword, db, doc, getDoc, setDoc, serverTimestamp } from './firebaseService';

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
    id: 'liquid-glass',
    title: 'iOS 27 Liquid Glass (推奨)',
    sub: '流体ガラス & ゼロボーダー',
    desc: '光学的透過・屈折と深度効果を備えた Glassium OS 最先端の近未来UIスタイル。',
  },
  {
    id: 'acrylic',
    title: 'Fluent Acrylic',
    sub: 'Windows 11 アクリル調',
    desc: '美しく洗練されたソフトブラーと均整の取れたタスクバー・ウィンドウ構成。',
  },
  {
    id: 'mica',
    title: 'Mica Alt',
    sub: '高コントラスト・マイカ調',
    desc: '壁紙の色調を自然に馴染ませる落ち着いたデスクトップテクスチャ。',
  },
  {
    id: 'neumorphic',
    title: 'Soft Neumorphism',
    sub: '立体エンボス・ソフトシャドウ',
    desc: '物理的な押し込み感とやわらかな光と影の質感を再現。',
  },
];

export const InitialSetupWizard: React.FC<InitialSetupWizardProps> = ({
  onComplete,
  initialUser,
  initialUiStyle = 'liquid-glass',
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

  const proceedWithUser = async (profile: UserProfile, isGuest: boolean) => {
    if (!isGuest && auth.currentUser) {
      try {
        const userRef = doc(db, 'users', auth.currentUser.uid);
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          const data = snap.data();
          if (data.profile && data.settings) {
            onComplete({
              user: data.profile,
              uiStyle: data.settings.uiStyle || initialUiStyle,
              theme: data.settings.theme || initialTheme,
              accentColor: data.settings.accentColor || initialAccent,
            });
            return;
          }
        }
      } catch {
        // offline fallback
      }
    }
    // If guest or first time login, start wizard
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
      name: name.trim() || 'Glassium User',
      avatar: selectedAvatar,
      createdAt: Date.now(),
    };

    const finalResult = {
      user: finalProfile,
      uiStyle: chosenUiStyle,
      theme: chosenTheme,
      accentColor: chosenAccent,
    };

    if (auth.currentUser) {
      try {
        await setDoc(doc(db, 'users', auth.currentUser.uid), {
          profile: finalProfile,
          settings: { uiStyle: chosenUiStyle, theme: chosenTheme, accentColor: chosenAccent },
          updatedAt: serverTimestamp(),
        });
      } catch {
        // offline fallback
      }
    }

    onComplete(finalResult);
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 select-none overflow-y-auto">
      {/* Immersive background backdrop */}
      <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-3xl" />
      <div
        className="fixed -top-32 -left-32 w-96 h-96 rounded-full blur-[110px] opacity-60 pointer-events-none transition-colors duration-500"
        style={{ background: chosenAccent }}
      />
      <div className="fixed -bottom-32 -right-32 w-96 h-96 rounded-full blur-[110px] opacity-40 bg-fuchsia-600 pointer-events-none" />

      <input type="file" ref={fileInputRef} accept="image/*" onChange={handleCustomAvatarUpload} className="hidden" />

      {/* Centered Compact Glassmorphism Card (Width ~440px) */}
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 w-full max-w-[440px] rounded-3xl bg-slate-900/90 border border-white/20 shadow-[0_25px_70px_rgba(0,0,0,0.7)] text-white overflow-hidden p-6 sm:p-7"
      >
        {authMode === 'gateway' && (
          <div className="space-y-6 text-center">
            <div>
              <div className="text-[10px] font-mono tracking-widest uppercase text-cyan-300 font-bold mb-1">
                GLASSIUM OS
              </div>
              <h1 className="text-xl font-black tracking-tight text-white">最高峰の次世代クラウドWebOS</h1>
              <p className="text-xs text-white/60 mt-1">認証またはゲストモードでデスクトップへ入る</p>
            </div>

            {authError && <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-500/30 text-rose-300 text-xs">{authError}</div>}

            <div className="space-y-3">
              <button
                onClick={handleGoogleLogin}
                disabled={isAuthenticating}
                className="w-full py-3 px-4 rounded-2xl bg-white hover:bg-slate-100 text-slate-950 font-bold text-xs shadow-lg transition flex items-center justify-center gap-2.5 cursor-pointer"
              >
                <Icon name="Globe" size={16} className="text-blue-600" />
                <span>Continue with Google (Gmail)</span>
              </button>

              <button
                onClick={() => setAuthMode('email-signin')}
                className="w-full py-3 px-4 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs border border-white/15 transition flex items-center justify-center gap-2.5 cursor-pointer"
              >
                <Icon name="Key" size={16} className="text-cyan-300" />
                <span>Continue with Email</span>
              </button>

              <button
                onClick={handleGuestLogin}
                className="w-full py-3 px-4 rounded-2xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 font-bold text-xs border border-cyan-400/30 transition flex items-center justify-center gap-2.5 cursor-pointer"
              >
                <Icon name="User" size={16} className="text-cyan-400" />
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
              <button type="button" onClick={() => setAuthMode('gateway')} className="text-xs text-white/60 hover:text-white">
                戻る
              </button>
            </div>

            {authError && <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-500/30 text-rose-300 text-xs">{authError}</div>}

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
                className="text-xs text-cyan-300 hover:underline"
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
                    {step === 3 && 'テーマとアクセントカラー'}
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
                <div className="space-y-4">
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
                          className={`w-10 h-10 rounded-xl p-1 border transition shrink-0 ${selectedAvatar === av.id ? 'border-cyan-400 bg-white/20' : 'border-white/10 bg-white/5'}`}
                        >
                          {av.svg}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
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
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-2.5">
                    {UI_STYLE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setChosenUiStyle(opt.id)}
                        className={`p-3 rounded-xl border text-left transition ${chosenUiStyle === opt.id ? 'bg-cyan-500/20 border-cyan-400' : 'bg-white/5 border-white/10'}`}
                      >
                        <div className="font-bold text-xs">{opt.title}</div>
                        <div className="text-[10px] text-white/60">{opt.sub}</div>
                      </button>
                    ))}
                  </div>

                  <div className="flex justify-between pt-2">
                    <button onClick={() => setStep(1)} className="px-4 py-2 rounded-xl bg-white/10 text-xs">戻る</button>
                    <button onClick={() => setStep(3)} className="px-5 py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-black text-xs">次へ</button>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-white/80 mb-2">テーマモード</label>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { id: 'dark', label: 'ディープダーク' },
                        { id: 'light', label: 'スノーライト' },
                      ].map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setChosenTheme(t.id as Theme)}
                          className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition ${chosenTheme === t.id ? 'bg-cyan-500/25 border-cyan-400 text-white' : 'bg-white/5 border-white/10 text-white/70'}`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex justify-between pt-2">
                    <button onClick={() => setStep(2)} className="px-4 py-2 rounded-xl bg-white/10 text-xs">戻る</button>
                    <button onClick={() => setStep(4)} className="px-5 py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-black text-xs">次へ</button>
                  </div>
                </div>
              )}

              {step === 4 && (
                <div className="space-y-5 text-center py-2">
                  <div className="w-14 h-14 rounded-2xl bg-cyan-400 text-slate-950 flex items-center justify-center mx-auto shadow-lg">
                    <Icon name="Check" size={28} className="stroke-[3]" />
                  </div>
                  <div>
                    <h3 className="font-bold text-base text-white">セットアップ完了</h3>
                    <p className="text-xs text-white/60 mt-1">GlassiumOS 5 のすべての機能をご利用いただけます。</p>
                  </div>

                  {/* High contrast crisp start button */}
                  <button
                    onClick={handleFinish}
                    className="w-full py-3.5 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-xs shadow-[0_10px_25px_rgba(6,182,212,0.4)] transition cursor-pointer"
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
