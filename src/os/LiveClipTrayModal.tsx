import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ClipboardCopy,
  Check,
  ClipboardPaste,
  Pin,
  Trash2,
  ExternalLink,
  Cloud,
  CloudOff,
  Search,
  Send,
} from 'lucide-react';
import { Icon } from './Icon';
import { soundService } from './soundService';
import { useOS } from './OSContext';
import type { TaskbarEdgePosition } from './NextGenTaskbar';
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
  pinned?: boolean;
}

const LOCAL_CLIPS_KEY = 'glassium_liveclip_local_v2';

function loadLocalClips(): ClipItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_CLIPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ClipItem[]) : [];
  } catch {
    return [];
  }
}

function saveLocalClips(list: ClipItem[]): void {
  try {
    localStorage.setItem(LOCAL_CLIPS_KEY, JSON.stringify(list.slice(0, 25)));
  } catch {
    // ignore storage errors
  }
}

function formatClipTime(ts: number, isJa: boolean): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return isJa ? 'たった今' : 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return isJa ? `${diffMin}分前` : `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return isJa ? `${diffHr}時間前` : `${diffHr}h ago`;
  return new Date(ts).toLocaleDateString(isJa ? 'ja-JP' : 'en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export const LiveClipTrayModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  edge?: TaskbarEdgePosition;
}> = ({ isOpen, onClose, edge }) => {
  const { openApp, triggerDynamicIsland, addNotification, language, theme, shellLayout } = useOS();
  const isJa = language === 'ja';
  const isLight = theme === 'light';

  const barEdge: TaskbarEdgePosition = edge ?? shellLayout.dockEdge;
  const isSideDock = barEdge === 'left' || barEdge === 'right';
  const [authUid, setAuthUid] = useState<string | null>(() => auth.currentUser?.uid || null);
  const [clips, setClips] = useState<ClipItem[]>(() => loadLocalClips());
  const [inputText, setInputText] = useState('');
  const [filterText, setFilterText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const lastSeenTopIdRef = useRef<string | null>(null);
  const initializedRef = useRef(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      initializedRef.current = false;
      lastSeenTopIdRef.current = null;
      setAuthUid(u?.uid || null);
      if (!u) {
        setClips(loadLocalClips());
      }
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
        saveLocalClips(list);

        const top = list[0];
        if (!initializedRef.current) {
          initializedRef.current = true;
          lastSeenTopIdRef.current = top?.id || null;
          return;
        }
        if (top && top.id !== lastSeenTopIdRef.current) {
          lastSeenTopIdRef.current = top.id;
          soundService.playNotify();
          triggerDynamicIsland(
            isJa ? 'LiveClip 受信' : 'LiveClip Received',
            top.text.slice(0, 48),
            'Layers'
          );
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

  const persistClips = async (updated: ClipItem[]) => {
    setClips(updated);
    saveLocalClips(updated);

    if (!auth.currentUser) return;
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
  };

  const addClipText = async (rawText: string) => {
    const text = rawText.trim();
    if (!text) return;
    soundService.playClick();

    const newClip: ClipItem = {
      id: 'clip-' + Date.now(),
      text,
      timestamp: Date.now(),
      pinned: false,
    };

    lastSeenTopIdRef.current = newClip.id;
    const deduped = clips.filter((c) => c.text !== text);
    const updated = [newClip, ...deduped].slice(0, 20);
    await persistClips(updated);

    triggerDynamicIsland(
      authUid ? (isJa ? 'LiveClip 同期完了' : 'LiveClip Synced') : isJa ? 'クリップを保存' : 'Clip Saved',
      text.slice(0, 42),
      'Layers',
      2200
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    const txt = inputText;
    setInputText('');
    await addClipText(txt);
  };

  const handlePasteFromClipboard = async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (txt.trim()) {
        await addClipText(txt);
      }
    } catch {
      // Clipboard read permission denied in iframe — focus input smoothly
    }
  };

  const handleCopy = (item: ClipItem) => {
    void navigator.clipboard.writeText(item.text);
    setCopiedId(item.id);
    soundService.playNotify();
    setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1800);
  };

  const handleTogglePin = async (id: string) => {
    const updated = clips.map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c));
    await persistClips(updated);
  };

  const handleDelete = async (id: string) => {
    const updated = clips.filter((c) => c.id !== id);
    await persistClips(updated);
  };

  const isUrl = (txt: string) => /^https?:\/\//i.test(txt.trim());

  const handleOpenUrl = (url: string) => {
    openApp('browser', { payload: { url: url.trim() } });
    onClose();
  };

  const sortedVisibleClips = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const filtered = q ? clips.filter((c) => c.text.toLowerCase().includes(q)) : clips;
    return [...filtered].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return b.timestamp - a.timestamp;
    });
  }, [clips, filterText]);

  const insets = shellLayout.snapWorkArea.insets;

  // Edge-adaptive container geometry & animation driven by live shellLayout insets
  const layoutPreset = useMemo(() => {
    if (barEdge === 'left') {
      return {
        className:
          'fixed w-[min(86vw,340px)] flex flex-col transition-[left,right,top,bottom] duration-200',
        style: {
          left: Math.max(16, insets.left + 12),
          top: Math.max(16, insets.top + 12),
          bottom: Math.max(16, insets.bottom + 12),
        } as React.CSSProperties,
        initial: { opacity: 0, x: -20, scale: 0.97 },
        animate: { opacity: 1, x: 0, scale: 1 },
        exit: { opacity: 0, x: -20, scale: 0.97 },
      };
    }
    if (barEdge === 'right') {
      return {
        className:
          'fixed w-[min(86vw,340px)] flex flex-col transition-[left,right,top,bottom] duration-200',
        style: {
          right: Math.max(16, insets.right + 12),
          top: Math.max(16, insets.top + 12),
          bottom: Math.max(16, insets.bottom + 12),
        } as React.CSSProperties,
        initial: { opacity: 0, x: 20, scale: 0.97 },
        animate: { opacity: 1, x: 0, scale: 1 },
        exit: { opacity: 0, x: 20, scale: 0.97 },
      };
    }
    if (barEdge === 'top') {
      return {
        className:
          'fixed w-[min(94vw,430px)] flex flex-col transition-[left,right,top,bottom] duration-200',
        style: {
          top: Math.max(16, insets.top + 12),
          right: Math.max(16, insets.right + 16),
          maxHeight: `min(520px, calc(100dvh - ${Math.max(100, insets.top + insets.bottom + 32)}px))`,
        } as React.CSSProperties,
        initial: { opacity: 0, y: -14, scale: 0.96 },
        animate: { opacity: 1, y: 0, scale: 1 },
        exit: { opacity: 0, y: -14, scale: 0.96 },
      };
    }
    return {
      className:
        'fixed w-[min(94vw,430px)] flex flex-col transition-[left,right,top,bottom] duration-200',
      style: {
        bottom: Math.max(16, insets.bottom + 12),
        right: Math.max(16, insets.right + 16),
        maxHeight: `min(520px, calc(100dvh - ${Math.max(100, insets.top + insets.bottom + 32)}px))`,
      } as React.CSSProperties,
      initial: { opacity: 0, y: 14, scale: 0.96 },
      animate: { opacity: 1, y: 0, scale: 1 },
      exit: { opacity: 0, y: 14, scale: 0.96 },
    };
  }, [barEdge, insets.left, insets.right, insets.top, insets.bottom]);

  const surfaceCls = isLight
    ? 'bg-white/75 border border-slate-900/12 text-slate-900'
    : 'bg-slate-900/62 border border-white/14 text-slate-100';
  const subtleText = isLight ? 'text-slate-600' : 'text-slate-300/80';
  const dividerCls = isLight ? 'border-slate-900/12' : 'border-white/14';

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <div className="fixed inset-0 z-[5350]" onClick={onClose} />
          <motion.div
            initial={layoutPreset.initial}
            animate={layoutPreset.animate}
            exit={layoutPreset.exit}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            style={layoutPreset.style}
            className={`liquid-glass-menu ${layoutPreset.className} z-[5400] p-4 gap-3 select-none overflow-hidden ${
              isLight ? 'text-slate-900' : 'text-slate-100'
            }`}
          >
            {/* Header */}
            <div className={`flex items-center justify-between gap-2 pb-2.5 border-b ${dividerCls}`}>
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                    isLight ? 'bg-sky-500/15 text-sky-600' : 'bg-cyan-500/20 text-cyan-300'
                  }`}
                >
                  <ClipboardCopy size={15} />
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="text-xs font-bold truncate">LiveClip</div>
                  <div className={`text-[10px] flex items-center gap-1 truncate ${subtleText}`}>
                    {authUid ? (
                      <>
                        <Cloud size={10} className="text-emerald-400 shrink-0" />
                        <span>{isJa ? 'クラウド同期オン' : 'Cloud Sync On'}</span>
                      </>
                    ) : (
                      <>
                        <CloudOff size={10} className="opacity-70 shrink-0" />
                        <span>{isJa ? 'ローカル保存モード' : 'Local Clipboard'}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {!authUid && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      window.dispatchEvent(new CustomEvent('open-glassium-setup'));
                    }}
                    className="liquid-glass-menu-btn h-7 px-2.5 text-[10px] whitespace-nowrap"
                  >
                    {isJa ? '同期ログイン' : 'Sign In'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className={`w-7 h-7 rounded-xl flex items-center justify-center transition cursor-pointer ${
                    isLight ? 'hover:bg-slate-900/10' : 'hover:bg-white/12'
                  }`}
                  aria-label={isJa ? '閉じる' : 'Close'}
                >
                  <Icon name="X" size={14} fluent={false} />
                </button>
              </div>
            </div>

            {/* Composer: Quick Add + Clipboard Paste */}
            <form onSubmit={handleSubmit} className="space-y-2">
              <div
                className={`flex items-center gap-1.5 px-2.5 h-10 rounded-2xl border ${
                  isLight
                    ? 'bg-white/85 border-slate-900/15 text-slate-900'
                    : 'bg-slate-950/65 border-white/18 text-white'
                }`}
              >
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  placeholder={isJa ? 'テキストや URL をクリップ...' : 'Clip text or URL...'}
                  className="flex-1 bg-transparent text-xs font-medium outline-none min-w-0 placeholder:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => void handlePasteFromClipboard()}
                  title={isJa ? 'クリップボードから貼付' : 'Paste from Clipboard'}
                  className={`w-7 h-7 rounded-lg flex items-center justify-center transition cursor-pointer shrink-0 ${
                    isLight ? 'hover:bg-slate-900/10 text-slate-700' : 'hover:bg-white/14 text-slate-200'
                  }`}
                >
                  <ClipboardPaste size={13} />
                </button>
                <button
                  type="submit"
                  disabled={!inputText.trim()}
                  title={isJa ? '追加' : 'Add'}
                  className="w-7 h-7 rounded-lg bg-cyan-400 hover:bg-cyan-300 disabled:opacity-35 text-slate-950 flex items-center justify-center transition cursor-pointer shrink-0"
                >
                  <Send size={12} />
                </button>
              </div>

              {clips.length > 3 && (
                <div
                  className={`flex items-center gap-2 px-3 h-8 rounded-xl border ${
                    isLight
                      ? 'bg-white/65 border-slate-900/10 text-slate-800'
                      : 'bg-slate-900/55 border-white/12 text-slate-100'
                  }`}
                >
                  <Search size={12} className="opacity-65 shrink-0" />
                  <input
                    type="text"
                    value={filterText}
                    onChange={(e) => setFilterText(e.target.value)}
                    placeholder={isJa ? '履歴を絞り込み...' : 'Filter clips...'}
                    className="flex-1 bg-transparent text-[11px] outline-none min-w-0"
                  />
                </div>
              )}
            </form>

            {/* Clip Cards List (Adapts cleanly between vertical Side Dock rail and compact Horizontal grid/stack) */}
            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar pr-0.5">
              {sortedVisibleClips.length === 0 ? (
                <div
                  className={`rounded-2xl p-6 text-center space-y-1.5 ${surfaceCls}`}
                >
                  <div className="text-xs font-semibold">
                    {isJa ? 'クリップ履歴はまだありません' : 'No clips yet'}
                  </div>
                  <div className={`text-[11px] ${subtleText}`}>
                    {isJa
                      ? 'メモやリンクを入力または貼り付けるとここに保存されます'
                      : 'Add or paste text and links to keep them handy here'}
                  </div>
                </div>
              ) : (
                <div className={isSideDock ? 'flex flex-col gap-2' : 'grid grid-cols-1 gap-2'}>
                  {sortedVisibleClips.map((item) => {
                    const urlItem = isUrl(item.text);
                    return (
                      <div
                        key={item.id}
                        className={`rounded-2xl p-3 flex flex-col gap-2 transition ${surfaceCls}`}
                      >
                        <div className="text-xs leading-relaxed break-all line-clamp-3 font-medium">
                          {item.text}
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1 border-t border-current/10">
                          <span className={`text-[10px] font-mono ${subtleText}`}>
                            {formatClipTime(item.timestamp, isJa)}
                          </span>

                          <div className="flex items-center gap-1">
                            {urlItem && (
                              <button
                                type="button"
                                onClick={() => handleOpenUrl(item.text)}
                                className="px-2 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 text-[10px] font-bold flex items-center gap-1 transition cursor-pointer"
                              >
                                <ExternalLink size={10} />
                                <span>{isJa ? '開く' : 'Open'}</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => void handleTogglePin(item.id)}
                              title={item.pinned ? (isJa ? 'ピン解除' : 'Unpin') : isJa ? '固定' : 'Pin'}
                              className={`w-6 h-6 rounded-lg flex items-center justify-center transition cursor-pointer ${
                                item.pinned
                                  ? 'bg-amber-400/25 text-amber-300'
                                  : isLight
                                  ? 'hover:bg-slate-900/10 text-slate-600'
                                  : 'hover:bg-white/12 text-slate-300'
                              }`}
                            >
                              <Pin size={11} />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleCopy(item)}
                              className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 transition cursor-pointer ${
                                copiedId === item.id
                                  ? 'bg-emerald-500/25 text-emerald-300'
                                  : isLight
                                  ? 'bg-slate-900/10 hover:bg-slate-900/16 text-slate-900'
                                  : 'bg-white/12 hover:bg-white/20 text-white'
                              }`}
                            >
                              {copiedId === item.id ? (
                                <>
                                  <Check size={10} />
                                  <span>{isJa ? '済' : 'Copied'}</span>
                                </>
                              ) : (
                                <>
                                  <ClipboardCopy size={10} />
                                  <span>{isJa ? 'コピー' : 'Copy'}</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleDelete(item.id)}
                              title={isJa ? '削除' : 'Delete'}
                              className="w-6 h-6 rounded-lg flex items-center justify-center opacity-65 hover:opacity-100 hover:bg-rose-500/20 hover:text-rose-300 transition cursor-pointer"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Compact Footer Status */}
            <div className={`pt-2 border-t flex items-center justify-between text-[10px] ${dividerCls} ${subtleText}`}>
              <span>
                {isJa
                  ? `${clips.length} 件のクリップ`
                  : `${clips.length} clip${clips.length === 1 ? '' : 's'}`}
              </span>
              <span>
                {isSideDock
                  ? isJa
                    ? 'サイドドック最適化レイアウト'
                    : 'Side Dock Rail Layout'
                  : isJa
                  ? 'ドック連動レイアウト'
                  : 'Dock Adaptive Layout'}
              </span>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};
