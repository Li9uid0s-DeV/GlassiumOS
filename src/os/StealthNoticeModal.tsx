import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ShieldAlert, X } from 'lucide-react';
import { setStealthNoticeAcknowledged } from './stealthLaunch';

export type StealthLaunchMode = 'about-blank' | 'blob';

export interface StealthNoticeModalProps {
  open: boolean;
  mode: StealthLaunchMode;
  isJa: boolean;
  isLight?: boolean;
  onCancel: () => void;
  onConfirm: (mode: StealthLaunchMode) => void;
}

export const StealthNoticeModal: React.FC<StealthNoticeModalProps> = ({
  open,
  mode,
  isJa,
  isLight = false,
  onCancel,
  onConfirm,
}) => {
  const [dontShowAgain, setDontShowAgain] = useState(false);

  useEffect(() => {
    if (open) setDontShowAgain(false);
  }, [open]);

  const modeLabel = mode === 'blob' ? 'blob://' : 'about:blank';

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          key="stealth-notice-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          onClick={onCancel}
          className="fixed inset-0 z-[1200] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            key="stealth-notice-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="stealth-notice-title"
            initial={{ opacity: 0, scale: 0.92, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 8 }}
            transition={{ type: 'spring', stiffness: 440, damping: 32, mass: 0.76 }}
            onClick={(e) => e.stopPropagation()}
            className={`os-fps-layer w-full max-w-md rounded-[24px] border p-5 space-y-4 shadow-2xl ${
              isLight
                ? 'bg-white/95 border-slate-200 text-slate-900'
                : 'bg-slate-900/92 border-white/15 text-white'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/35 text-amber-400 flex items-center justify-center shrink-0">
                  <ShieldAlert size={18} />
                </span>
                <div>
                  <h3 id="stealth-notice-title" className="text-sm font-bold tracking-tight">
                    {isJa
                      ? `ステルス起動（${modeLabel}）の確認`
                      : `Before Launching Stealth (${modeLabel})`}
                  </h3>
                  <p className="text-[11px] opacity-60">
                    {isJa ? '起動前に次の点をご確認ください' : 'Please review these limits before continuing'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCancel}
                aria-label={isJa ? '閉じる' : 'Close'}
                className={`os-hyper-dock-btn w-7 h-7 rounded-lg flex items-center justify-center opacity-65 hover:opacity-100 cursor-pointer ${
                  isLight ? 'hover:bg-slate-900/8' : 'hover:bg-white/10'
                }`}
              >
                <X size={15} />
              </button>
            </div>

            <ul className="space-y-2 text-xs leading-relaxed opacity-85">
              <li className="flex gap-2">
                <span className="opacity-50 shrink-0">·</span>
                <span>
                  {isJa
                    ? 'タブの見た目（タイトル・アイコン）とアドレスバー表示を変更する機能であり、通信経路やネットワーク側の記録を隠すものではありません。'
                    : 'This changes the tab title, icon, and address-bar wrapper only. It does not hide network traffic or administrator logs.'}
                </span>
              </li>
              <li className="flex gap-2">
                <span className="opacity-50 shrink-0">·</span>
                <span>
                  {isJa
                    ? 'ブラウザのポップアップブロックや環境設定によっては、新しいタブを開けない場合があります。'
                    : 'Your browser pop-up blocker or sandbox rules may prevent the new tab from opening.'}
                </span>
              </li>
              <li className="flex gap-2">
                <span className="opacity-50 shrink-0">·</span>
                <span>
                  {isJa
                    ? '埋め込みタブ内では、一部の外部ログインやダウンロード・ショートカットが制限されることがあります。'
                    : 'Some external sign-ins, downloads, or keyboard shortcuts may be restricted inside the wrapped tab.'}
                </span>
              </li>
            </ul>

            <label
              className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs cursor-pointer select-none transition-colors ${
                isLight
                  ? 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                  : 'bg-white/[0.05] border-white/10 hover:bg-white/[0.08]'
              }`}
            >
              <input
                type="checkbox"
                checked={dontShowAgain}
                onChange={(e) => setDontShowAgain(e.target.checked)}
                className="w-4 h-4 accent-indigo-500 rounded cursor-pointer shrink-0"
              />
              <span>
                {isJa ? '次回からこの注意を表示しない' : "Don't show this notice again"}
              </span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onCancel}
                className={`os-hyper-dock-btn px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  isLight
                    ? 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                    : 'bg-white/10 hover:bg-white/15 text-white'
                }`}
              >
                {isJa ? 'キャンセル' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (dontShowAgain) {
                    setStealthNoticeAcknowledged(true);
                  }
                  onConfirm(mode);
                }}
                className="os-hyper-dock-btn px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-bold cursor-pointer"
              >
                {isJa ? '理解して起動' : 'Understand & Launch'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
