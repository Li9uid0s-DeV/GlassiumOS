import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Icon } from './Icon';
import { soundService } from './soundService';
import { useOS } from './OSContext';
import { db, auth, doc, setDoc, onSnapshot, serverTimestamp } from './firebaseService';

interface ClipItem {
  id: string;
  text: string;
  timestamp: number;
}

export const LiveClipTrayModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const { openApp, triggerDynamicIsland } = useOS();
  const [clips, setClips] = useState<ClipItem[]>([]);
  const [inputText, setInputText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Firestore sync for LiveClip
  useEffect(() => {
    if (!isOpen || !auth.currentUser) return;
    const uid = auth.currentUser.uid;
    const ref = doc(db, 'users', uid, 'data', 'liveclip');
    const unsubscribe = onSnapshot(ref, (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (Array.isArray(data.clips)) {
          setClips(data.clips);
        }
      }
    }, () => {});
    return () => unsubscribe();
  }, [isOpen]);

  const handleAddClip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    const text = inputText.trim();
    setInputText('');
    soundService.playClick();

    const newClip: ClipItem = {
      id: 'clip-' + Date.now(),
      text,
      timestamp: Date.now(),
    };

    const updated = [newClip, ...clips].slice(0, 10);
    setClips(updated);

    if (auth.currentUser) {
      try {
        const uid = auth.currentUser.uid;
        await setDoc(doc(db, 'users', uid, 'data', 'liveclip'), { clips: updated, updatedAt: serverTimestamp() });
      } catch {
        // ignore offline
      }
    }
    triggerDynamicIsland('LiveClip Synced', 'Multi-device clipboard', 'Copy');
  };

  const handleCopy = (item: ClipItem) => {
    navigator.clipboard.writeText(item.text);
    setCopiedId(item.id);
    soundService.playNotify();
    setTimeout(() => setCopiedId(null), 2000);
  };

  const isUrl = (txt: string) => /^https?:\/\//i.test(txt);

  const handleOpenUrl = (url: string) => {
    openApp('browser', { payload: { url } });
    onClose();
  };

  if (!isOpen) return null;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.94, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.94, y: 10 }}
      className="absolute bottom-16 right-4 z-[5000] w-88 rounded-3xl bg-slate-900/90 backdrop-blur-3xl border border-white/20 p-5 shadow-2xl text-white select-none"
    >
      <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-xl bg-cyan-500/20 text-cyan-300 flex items-center justify-center">
            <Icon name="Copy" size={14} />
          </div>
          <span className="font-bold text-xs">LiveClip マルチデバイス同期</span>
        </div>
        <button onClick={onClose} className="p-1 rounded-lg text-white/60 hover:text-white">
          <Icon name="X" size={15} />
        </button>
      </div>

      {!auth.currentUser ? (
        <div className="text-center py-6 text-xs text-white/60 space-y-2">
          <div>Google またはメールでログインすると複数端末間でクリップボードが自動同期されます。</div>
          <div className="text-[10px] text-cyan-300">現在はローカルセッションモードです。</div>
        </div>
      ) : (
        <form onSubmit={handleAddClip} className="mb-4">
          <div className="flex items-center gap-2 bg-black/40 rounded-2xl px-3 py-2 border border-white/15 focus-within:border-cyan-400">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="テキストやURLを送信して同期..."
              className="flex-1 bg-transparent text-xs text-white outline-none placeholder:text-white/40"
            />
            <button
              type="submit"
              disabled={!inputText.trim()}
              className="p-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 disabled:opacity-30"
            >
              <Icon name="Send" size={13} />
            </button>
          </div>
        </form>
      )}

      <div className="space-y-2 max-h-64 overflow-y-auto">
        {clips.length === 0 ? (
          <div className="text-center py-6 text-xs text-white/40">クリップ履歴はありません</div>
        ) : (
          clips.map((item) => (
            <div key={item.id} className="p-3 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center justify-between gap-3 group">
              <div className="truncate flex-1">
                <div className="text-xs text-white truncate">{item.text}</div>
                <div className="text-[9px] text-white/40 font-mono mt-0.5">
                  {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {isUrl(item.text) && (
                  <button
                    onClick={() => handleOpenUrl(item.text)}
                    className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-cyan-300 transition"
                    title="ブラウザで開く"
                  >
                    <Icon name="ExternalLink" size={13} />
                  </button>
                )}
                <button
                  onClick={() => handleCopy(item)}
                  className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition"
                  title="コピー"
                >
                  <Icon name={copiedId === item.id ? 'Check' : 'Copy'} size={13} className={copiedId === item.id ? 'text-emerald-400' : ''} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </motion.div>
  );
};
