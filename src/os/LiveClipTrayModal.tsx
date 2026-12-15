import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { ClipboardCopy, Check } from 'lucide-react';
import { Icon } from './Icon';
import { soundService } from './soundService';
import { useOS } from './OSContext';
import {
  db,
  auth,
  doc,
  setDoc,
  onSnapshot,
  serverTimestamp,
  onAuthStateChanged,
  OperationType,
  handleFirestoreError,
} from './firebaseService';

interface ClipItem {
  id: string;
  text: string;
  timestamp: number;
}

export const LiveClipTrayModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const { openApp, triggerDynamicIsland, addNotification, language } = useOS();
  const isJa = language === 'ja';
  const [authUid, setAuthUid] = useState<string | null>(() => auth.currentUser?.uid || null);
  const [clips, setClips] = useState<ClipItem[]>([]);
  const [inputText, setInputText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const lastSeenTopIdRef = useRef<string | null>(null);
  const initializedRef = useRef(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      initializedRef.current = false;
      lastSeenTopIdRef.current = null;
      setAuthUid(u?.uid || null);
      if (!u) setClips([]);
    });
    return () => unsub();
  }, []);

  // Background & live Firestore sync for LiveClip with toast alert on incoming remote clip
  useEffect(() => {
    if (!authUid) return;
    const path = `users/${authUid}/data/liveclip`;
    const ref = doc(db, 'users', authUid, 'data', 'liveclip');
    const unsubscribe = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        if (!Array.isArray(data.clips)) return;
        const list = data.clips as ClipItem[];
        setClips(list);

        const top = list[0];
        if (!initializedRef.current) {
          initializedRef.current = true;
          lastSeenTopIdRef.current = top?.id || null;
          return;
        }
        if (top && top.id !== lastSeenTopIdRef.current) {
          lastSeenTopIdRef.current = top.id;
          soundService.playNotify();
          triggerDynamicIsland(isJa ? 'LiveClip 受信' : 'LiveClip Received', top.text.slice(0, 48), 'Layers');
          addNotification({
            title: isJa ? 'LiveClip 同期受信' : 'LiveClip Synced',
            message: top.text.slice(0, 100),
            icon: 'Layers',
            app: 'LiveClip',
          });
        }
      },
      (err) => {
        console.warn('LiveClip sync warning:', path, err);
      }
    );
    return () => unsubscribe();
  }, [addNotification, authUid, isJa, triggerDynamicIsland]);

  const handleAddClip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !auth.currentUser) return;
    const text = inputText.trim();
    setInputText('');
    soundService.playClick();

    const newClip: ClipItem = {
      id: 'clip-' + Date.now(),
      text,
      timestamp: Date.now(),
    };

    lastSeenTopIdRef.current = newClip.id;
    const updated = [newClip, ...clips].slice(0, 15);
    setClips(updated);

    const uid = auth.currentUser.uid;
    const path = `users/${uid}/data/liveclip`;
    try {
      await setDoc(doc(db, 'users', uid, 'data', 'liveclip'), {
        clips: updated,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
    triggerDynamicIsland(
      isJa ? 'LiveClip 同期完了' : 'LiveClip Synced',
      isJa ? 'マルチデバイスクリップボード' : 'Multi-device clipboard',
      'Layers'
    );
  };

  const handleCopy = (item: ClipItem) => {
    void navigator.clipboard.writeText(item.text);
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
      className="fixed bottom-16 right-4 z-[5400] w-88 max-w-[92vw] rounded-3xl bg-slate-900/90 backdrop-blur-3xl border border-white/20 p-5 shadow-2xl text-white select-none"
    >
      <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-xl bg-cyan-500/20 text-cyan-300 flex items-center justify-center">
            <ClipboardCopy size={14} />
          </div>
          <span className="font-bold text-xs">
            {isJa ? 'LiveClip マルチデバイス同期' : 'LiveClip Cross-Device Sync'}
          </span>
        </div>
        <button type="button" onClick={onClose} className="p-1 rounded-lg text-white/60 hover:text-white cursor-pointer">
          <Icon name="X" size={15} />
        </button>
      </div>

      {!authUid ? (
        <div className="text-center py-6 text-xs text-white/65 space-y-3">
          <div>
            {isJa
              ? 'Google またはメールでログインすると複数端末間でクリップボードが自動同期されます。'
              : 'Sign in with Google or email to sync your clipboard automatically across devices.'}
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              window.dispatchEvent(new CustomEvent('open-glassium-setup'));
            }}
            className="px-4 py-2 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs cursor-pointer"
          >
            {isJa ? 'サインインする' : 'Sign In'}
          </button>
        </div>
      ) : (
        <form onSubmit={handleAddClip} className="mb-4">
          <div className="flex items-center gap-2 bg-black/40 rounded-2xl px-3 py-2 border border-white/15 focus-within:border-cyan-400">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={isJa ? 'テキストやURLを送信して同期...' : 'Send text or URL to sync...'}
              className="flex-1 bg-transparent text-xs text-white outline-none placeholder:text-white/40"
            />
            <button
              type="submit"
              disabled={!inputText.trim()}
              className="p-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 disabled:opacity-30 cursor-pointer"
            >
              <Icon name="Send" size={13} />
            </button>
          </div>
        </form>
      )}

      <div className="space-y-2 max-h-64 overflow-y-auto">
        {clips.length === 0 ? (
          <div className="text-center py-6 text-xs text-white/40">
            {isJa ? 'クリップ履歴はありません' : 'No clip history yet'}
          </div>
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
                    type="button"
                    onClick={() => handleOpenUrl(item.text)}
                    className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-cyan-300 transition cursor-pointer"
                    title={isJa ? 'ブラウザで開く' : 'Open in Browser'}
                  >
                    <Icon name="ExternalLink" size={13} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleCopy(item)}
                  className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
                  title={isJa ? 'コピー' : 'Copy'}
                >
                  {copiedId === item.id ? (
                    <Check size={13} className="text-emerald-400" />
                  ) : (
                    <ClipboardCopy size={13} />
                  )}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </motion.div>
  );
};
