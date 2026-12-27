import React, { useState, useEffect, useRef } from 'react';
import { Icon } from '../Icon';
import { useOS } from '../OSContext';
import { globalAudio, GlobalAudioState } from '../globalAudioManager';
import {
  auth,
  db,
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
  serverTimestamp,
  OperationType,
  handleFirestoreError,
  onAuthStateChanged,
} from '../firebaseService';
import {
  GameRatingSummary,
  SharedStickyNote,
  subscribeSharedStickyNotes,
  upsertSharedStickyNote,
  removeSharedStickyNote,
  transferStickyToNewNote,
} from '../cloudSyncService';
import { GameHubItem } from './gameHubCatalog';
import { gameAudioEngine } from './gameAudioEngine';

interface GameHubOverlayProps {
  game: GameHubItem;
  isOverlayOpen: boolean;
  isChatOnlyOpen: boolean;
  onCloseOverlay: () => void;
  onCloseChatOnly: () => void;
  ratingSummary: GameRatingSummary;
  onSubmitVote: (score: number) => Promise<void>;
  isRecording: boolean;
  recordElapsedSec: number;
  onToggleRecord: () => void;
  onCaptureScreenshot: () => void;
  stageRef: React.RefObject<HTMLDivElement>;
}

interface OverlayChatMsg {
  id: string;
  user: string;
  text: string;
  timestamp: number;
  uid?: string;
}

interface MiniTab {
  id: string;
  title: string;
  url: string;
  inputUrl: string;
}

type WidgetKey = 'rating' | 'info' | 'chat' | 'capture' | 'browser' | 'perf' | 'music' | 'sticky';

const WIDGET_META: Array<{ key: WidgetKey; label: string; labelJa: string; icon: string }> = [
  { key: 'rating', label: 'Rating', labelJa: '評価', icon: 'Star' },
  { key: 'info', label: 'Info', labelJa: 'INFO', icon: 'Clock' },
  { key: 'chat', label: 'Chat', labelJa: 'チャット', icon: 'MessageSquare' },
  { key: 'capture', label: 'Capture', labelJa: '録画', icon: 'Camera' },
  { key: 'browser', label: 'Browser', labelJa: 'ブラウザ', icon: 'Globe' },
  { key: 'perf', label: 'Perf', labelJa: 'パフォーマンス', icon: 'Activity' },
  { key: 'music', label: 'Music', labelJa: '音楽', icon: 'Music' },
  { key: 'sticky', label: 'Sticky', labelJa: '付箋', icon: 'StickyNote' },
];

const glassCardStyle: React.CSSProperties = {
  background: 'linear-gradient(155deg, rgba(14,19,34,0.82), rgba(7,10,20,0.88))',
  backdropFilter: 'blur(26px) saturate(180%)',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.16), 0 18px 42px rgba(0,0,0,0.52)',
};

export function GameHubOverlay({
  game,
  isOverlayOpen,
  isChatOnlyOpen,
  onCloseOverlay,
  onCloseChatOnly,
  ratingSummary,
  onSubmitVote,
  isRecording,
  recordElapsedSec,
  onToggleRecord,
  onCaptureScreenshot,
}: GameHubOverlayProps) {
  const { language, user, temperature, resolvedAccentHex, resolvedAccentRgb, openApp, triggerDynamicIsland } = useOS();
  const isJa = language === 'ja';

  const [visibleWidgets, setVisibleWidgets] = useState<Record<WidgetKey, boolean>>({
    rating: true,
    info: true,
    chat: true,
    capture: true,
    browser: true,
    perf: true,
    music: true,
    sticky: true,
  });

  // Clock & Battery
  const [now, setNow] = useState(() => new Date());
  const [batteryPct, setBatteryPct] = useState<number>(94);
  const [batteryCharging, setBatteryCharging] = useState<boolean>(true);

  // Performance Monitor (Real FPS + JS Heap Memory)
  const [fps, setFps] = useState<number>(60);
  const [memMb, setMemMb] = useState<number>(128);

  // Music Player State (Wired directly to OS Global Audio Manager)
  const [musicState, setMusicState] = useState<GlobalAudioState>(() => globalAudio.getState());

  // Star Vote Hover
  const [hoverStar, setHoverStar] = useState<number>(0);
  const [voteBusy, setVoteBusy] = useState(false);

  // Firestore Chat (Synced with GlassiumChat channels)
  const [authUid, setAuthUid] = useState<string | null>(() => auth.currentUser?.uid || null);
  const [chatChannel, setChatChannel] = useState<'game-hub' | 'general' | 'random' | 'links'>('game-hub');
  const [chatMsgs, setChatMsgs] = useState<OverlayChatMsg[]>([]);
  const [chatInput, setChatInput] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Tabbed Mini Browser
  const [tabs, setTabs] = useState<MiniTab[]>([
    {
      id: 'tab-1',
      title: 'Wikipedia',
      url: 'https://en.m.wikipedia.org/wiki/Video_game',
      inputUrl: 'https://en.m.wikipedia.org/wiki/Video_game',
    },
  ]);
  const [activeTabId, setActiveTabId] = useState('tab-1');

  // Shared Sticky Notes (Synced with Desktop & GlassiumOS Note)
  const [stickies, setStickies] = useState<SharedStickyNote[]>([]);
  const draggingStickyRef = useRef<{ id: string; ox: number; oy: number } | null>(null);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (u) => setAuthUid(u?.uid || null));
    return () => unsubAuth();
  }, []);

  useEffect(() => globalAudio.subscribe(setMusicState), []);
  useEffect(() => subscribeSharedStickyNotes(setStickies), []);

  // Clock + Battery
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    const nav = navigator as Navigator & {
      getBattery?: () => Promise<{ level: number; charging: boolean }>;
    };
    if (nav.getBattery) {
      nav
        .getBattery()
        .then((b) => {
          setBatteryPct(Math.round(b.level * 100));
          setBatteryCharging(b.charging);
        })
        .catch(() => {});
    }
    return () => window.clearInterval(timer);
  }, []);

  // Live FPS + Memory loop (only active when overlay is open)
  useEffect(() => {
    if (!isOverlayOpen) return;
    let frames = 0;
    let last = performance.now();
    let rafId = 0;
    const tick = (t: number) => {
      frames += 1;
      if (t - last >= 500) {
        setFps(Math.min(240, Math.round((frames * 1000) / (t - last))));
        frames = 0;
        last = t;
        const perfMem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
        if (perfMem?.usedJSHeapSize) {
          setMemMb(Math.round(perfMem.usedJSHeapSize / (1024 * 1024)));
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isOverlayOpen]);

  // Firestore Chat & Voice Lounge participant sync
  useEffect(() => {
    if (!authUid) {
      setChatMsgs([
        {
          id: 'local-welcome',
          user: 'Glassium System',
          text: isJa
            ? 'ログインすると GlassiumChat チャンネルとリアルタイム同期されます。ローカルチャットとしても利用可能です。'
            : 'Sign in to sync live with GlassiumChat channels, or post locally right here.',
          timestamp: Date.now(),
        },
      ]);
      return;
    }
    const path = `channels/${chatChannel}/messages`;
    const q = query(collection(db, 'channels', chatChannel, 'messages'), orderBy('timestamp', 'asc'), limit(40));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: OverlayChatMsg[] = [];
        snap.forEach((d) => list.push({ id: d.id, ...(d.data() as Omit<OverlayChatMsg, 'id'>) }));
        setChatMsgs(list);
        setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      },
      (err) => {
        console.warn('Overlay chat sync warning:', err);
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return () => unsub();
  }, [authUid, chatChannel, isJa]);

  // Sync GlassiumChat Voice Lounge participants into Game Audio VC Mixer
  useEffect(() => {
    if (!authUid) return;
    const q = query(collection(db, 'voiceRooms', 'general-voice', 'participants'), limit(20));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: Array<{ uid: string; name: string; muted?: boolean }> = [];
        snap.forEach((d) => {
          const data = d.data() as { uid?: string; name?: string; muted?: boolean };
          if (data.name) list.push({ uid: data.uid || d.id, name: data.name, muted: data.muted });
        });
        if (list.length > 0) gameAudioEngine.syncRemoteVcParticipants(list);
      },
      () => {}
    );
    return () => unsub();
  }, [authUid]);

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim().slice(0, 2000);
    if (!text) return;
    setChatInput('');
    if (!auth.currentUser) {
      setChatMsgs((prev) => [
        ...prev,
        { id: `local-${Date.now()}`, user: user?.name || 'Guest', text, timestamp: Date.now() },
      ]);
      return;
    }
    const path = `channels/${chatChannel}/messages`;
    try {
      await addDoc(collection(db, 'channels', chatChannel, 'messages'), {
        uid: auth.currentUser.uid,
        user: (user?.name || auth.currentUser.displayName || 'Player').slice(0, 80),
        avatar: (user?.avatar || 'avatar-1').slice(0, 80),
        text,
        timestamp: Date.now(),
        serverTime: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  // Tabbed Mini Browser helpers (strictly isolated opaque sandbox, blocks same-origin & unsafe schemes)
  const [miniBrowserNotice, setMiniBrowserNotice] = useState<string | null>(null);
  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];

  const sanitizeExternalMiniUrl = (input: string): string | null => {
    try {
      const parsed = new URL(input);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      if (typeof window !== 'undefined' && parsed.origin === window.location.origin) return null;
      return parsed.href;
    } catch {
      return null;
    }
  };

  const safeActiveMiniUrl = activeTab ? sanitizeExternalMiniUrl(activeTab.url) : null;

  const navigateMiniTab = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTab) return;
    let raw = activeTab.inputUrl.trim();
    if (!raw) return;
    if (!/^https?:\/\//i.test(raw)) {
      raw = raw.includes('.') && !raw.includes(' ')
        ? `https://${raw}`
        : `https://www.bing.com/search?q=${encodeURIComponent(raw)}`;
    }
    const safeUrl = sanitizeExternalMiniUrl(raw);
    if (!safeUrl) {
      setMiniBrowserNotice(
        isJa
          ? 'セキュリティ保護のため、GlassiumOS と同一オリジンまたは http(s) 以外の URL はミニブラウザで開けません。'
          : 'Blocked: same-origin and non-http(s) URLs are not allowed in the isolated mini-browser.'
      );
      return;
    }
    setMiniBrowserNotice(null);
    const label = safeUrl.replace(/^https?:\/\//, '').split('/')[0].slice(0, 18) || 'Page';
    setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? { ...t, url: safeUrl, inputUrl: safeUrl, title: label } : t)));
  };

  const addMiniTab = () => {
    const id = `tab-${Date.now()}`;
    const next: MiniTab = {
      id,
      title: isJa ? '新規タブ' : 'New Tab',
      url: 'https://www.bing.com',
      inputUrl: 'https://www.bing.com',
    };
    setTabs((prev) => [...prev, next]);
    setActiveTabId(id);
  };

  const closeMiniTab = (id: string) => {
    setTabs((prev) => {
      if (prev.length <= 1) return prev;
      const filtered = prev.filter((t) => t.id !== id);
      if (activeTabId === id) setActiveTabId(filtered[0].id);
      return filtered;
    });
  };

  // Sticky Note helpers
  const createOverlaySticky = () => {
    upsertSharedStickyNote({
      id: `sticky-${Date.now()}`,
      title: `${game.title} Memo`,
      text: '',
      color: 'cyan',
      x: 420 + (stickies.length % 4) * 24,
      y: 120 + (stickies.length % 4) * 24,
      pinnedToGame: true,
      updatedAt: Date.now(),
    });
  };

  const handleSaveStickyToNote = async (st: SharedStickyNote) => {
    const created = await transferStickyToNewNote(st);
    triggerDynamicIsland(
      isJa ? 'Noteへ転送完了' : 'Saved to Note',
      created.title,
      'StickyNote'
    );
    openApp('notepad', { payload: { noteId: created.id } });
  };

  const handleStickyPointerDown = (e: React.PointerEvent, st: SharedStickyNote) => {
    draggingStickyRef.current = { id: st.id, ox: e.clientX - st.x, oy: e.clientY - st.y };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleStickyPointerMove = (e: React.PointerEvent, st: SharedStickyNote) => {
    if (!draggingStickyRef.current || draggingStickyRef.current.id !== st.id) return;
    upsertSharedStickyNote({
      ...st,
      x: Math.max(12, Math.min(window.innerWidth - 260, e.clientX - draggingStickyRef.current.ox)),
      y: Math.max(56, Math.min(window.innerHeight - 180, e.clientY - draggingStickyRef.current.oy)),
    });
  };

  const formatTimer = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  const renderChatCard = (standalone: boolean) => (
    <div
      className={`rounded-2xl p-3 flex flex-col text-white ${standalone ? 'w-80 h-[420px]' : 'h-full min-h-[210px]'}`}
      style={glassCardStyle}
    >
      <div className="flex items-center justify-between gap-2 pb-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold">
          <Icon name="MessageSquare" size={14} style={{ color: resolvedAccentHex }} />
          <span>{isJa ? 'ゲームチャット' : 'Game Chat'}</span>
        </div>
        <div className="flex items-center gap-1">
          {(['game-hub', 'general', 'random', 'links'] as const).map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => setChatChannel(ch)}
              className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition cursor-pointer ${
                chatChannel === ch ? 'text-black font-bold' : 'text-white/55 hover:text-white'
              }`}
              style={chatChannel === ch ? { background: resolvedAccentHex } : undefined}
            >
              #{ch === 'game-hub' ? 'game' : ch}
            </button>
          ))}
          {standalone && (
            <button
              type="button"
              onClick={onCloseChatOnly}
              className="p-1 text-white/60 hover:text-white cursor-pointer"
            >
              <Icon name="X" size={13} />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto space-y-2 pr-1 text-[11px]">
        {chatMsgs.map((m) => (
          <div key={m.id} className="rounded-xl px-2.5 py-1.5 bg-white/[0.05]">
            <div className="flex items-center justify-between gap-2 mb-0.5">
              <span className="font-semibold text-white/90 truncate">{m.user}</span>
              <span className="text-[9px] font-mono tabular-nums text-white/40">
                {new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
            <p className="text-white/75 break-words leading-relaxed">{m.text}</p>
          </div>
        ))}
        <div ref={chatEndRef} />
      </div>

      <form onSubmit={handleSendChat} className="mt-2 flex items-center gap-1.5">
        <input
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
          placeholder={isJa ? `#${chatChannel} へメッセージを送信...` : `Message #${chatChannel}...`}
          className="flex-1 px-2.5 py-1.5 rounded-xl bg-black/35 text-xs text-white placeholder-white/40 outline-none"
          style={{ boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.1)' }}
        />
        <button
          type="submit"
          className="w-8 h-8 rounded-xl flex items-center justify-center text-black cursor-pointer shrink-0"
          style={{ background: resolvedAccentHex }}
        >
          <Icon name="Send" size={13} />
        </button>
      </form>
    </div>
  );

  // Determine which sticky notes to render:
  // - When overlay is open & sticky widget enabled: show all stickies
  // - When overlay is closed: keep pinnedToGame stickies floating at reduced opacity on top of the game!
  const visibleStickies = isOverlayOpen
    ? visibleWidgets.sticky
      ? stickies
      : []
    : stickies.filter((s) => s.pinnedToGame);

  return (
    <>
      {/* 1. Standalone Slide-Out Chat Panel (when Chat button clicked in pill without opening full overlay) */}
      {!isOverlayOpen && isChatOnlyOpen && (
        <div className="absolute top-16 right-4 z-40 animate-in fade-in slide-in-from-right-4 duration-150">
          {renderChatCard(true)}
        </div>
      )}

      {/* 2. Full In-Game Overlay (Blurred Backdrop + 8 Modular Widgets + Bottom Dock) */}
      {isOverlayOpen && (
        <div
          className="absolute inset-0 z-40 flex flex-col justify-between p-4 pt-16 pb-3 overflow-hidden"
          style={{
            background: 'rgba(5, 8, 16, 0.56)',
            backdropFilter: 'blur(20px) saturate(165%)',
          }}
        >
          {/* Top-Center: Active Game Title & Logged-in Star Rating */}
          {visibleWidgets.rating && (
            <div className="mx-auto mb-3 rounded-2xl px-5 py-2.5 flex flex-wrap items-center justify-center gap-4" style={glassCardStyle}>
              <div>
                <div className="text-[10px] text-white/50">{isJa ? 'プレイ中のタイトル' : 'Now Playing'}</div>
                <div className="text-sm font-bold">{isJa ? game.titleJa || game.title : game.title}</div>
              </div>
              <div className="h-6 w-px bg-white/10" />
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => {
                  const active = (hoverStar || ratingSummary.userScore || 0) >= star;
                  return (
                    <button
                      key={star}
                      type="button"
                      disabled={voteBusy}
                      onMouseEnter={() => setHoverStar(star)}
                      onMouseLeave={() => setHoverStar(0)}
                      onClick={async () => {
                        setVoteBusy(true);
                        try {
                          await onSubmitVote(star);
                        } finally {
                          setVoteBusy(false);
                        }
                      }}
                      className="p-0.5 transition-transform hover:scale-110 cursor-pointer"
                      title={authUid ? `${star} ★` : isJa ? 'ログインして評価' : 'Sign in to rate'}
                    >
                      <Icon
                        name="Star"
                        size={17}
                        className={active ? 'text-amber-400 fill-amber-400' : 'text-white/30'}
                      />
                    </button>
                  );
                })}
                <span className="ml-1 text-xs font-mono tabular-nums text-white/80">
                  {ratingSummary.count > 0 ? `${ratingSummary.average.toFixed(1)} (${ratingSummary.count})` : 'NEW'}
                </span>
              </div>
            </div>
          )}

          {/* Main 3-Column Widget Grid */}
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 overflow-y-auto pr-1">
            {/* LEFT COLUMN: Chat + Capture + Tabbed Mini Browser */}
            <div className="lg:col-span-4 flex flex-col gap-3 min-h-0">
              {visibleWidgets.chat && <div className="flex-1 min-h-[190px]">{renderChatCard(false)}</div>}

              {visibleWidgets.capture && (
                <div className="rounded-2xl p-3 text-white space-y-2.5" style={glassCardStyle}>
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="flex items-center gap-1.5">
                      <Icon name="Camera" size={14} style={{ color: resolvedAccentHex }} />
                      {isJa ? 'キャプチャ & 画面録画' : 'Capture & Recording'}
                    </span>
                    {isRecording && (
                      <span className="font-mono tabular-nums text-[11px] text-rose-400 font-bold">
                        REC {formatTimer(recordElapsedSec)}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={onCaptureScreenshot}
                      className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer"
                    >
                      <Icon name="Image" size={14} />
                      <span>{isJa ? 'PNG 保存' : 'Screenshot'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onToggleRecord}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                        isRecording ? 'bg-rose-500 text-white' : 'bg-white/10 hover:bg-white/15 text-white'
                      }`}
                    >
                      <Icon name={isRecording ? 'Square' : 'Video'} size={14} />
                      <span>{isRecording ? (isJa ? '録画停止' : 'Stop Rec') : isJa ? '画面録画' : 'Record'}</span>
                    </button>
                  </div>
                </div>
              )}

              {visibleWidgets.browser && activeTab && (
                <div className="rounded-2xl p-2.5 text-white flex flex-col h-56" style={glassCardStyle}>
                  <div className="flex items-center gap-1 overflow-x-auto pb-1.5">
                    {tabs.map((tb) => (
                      <div
                        key={tb.id}
                        className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] shrink-0 cursor-pointer ${
                          tb.id === activeTab.id ? 'bg-white/15 text-white font-semibold' : 'bg-white/5 text-white/60'
                        }`}
                        onClick={() => setActiveTabId(tb.id)}
                      >
                        <span className="max-w-[82px] truncate">{tb.title}</span>
                        {tabs.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              closeMiniTab(tb.id);
                            }}
                            className="hover:text-rose-300 cursor-pointer"
                          >
                            <Icon name="X" size={10} />
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={addMiniTab}
                      className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer"
                      title={isJa ? 'タブを追加' : 'New Tab'}
                    >
                      <Icon name="Plus" size={12} />
                    </button>
                  </div>
                  <form onSubmit={navigateMiniTab} className="flex items-center gap-1.5 mb-1.5">
                    <input
                      value={activeTab.inputUrl}
                      onChange={(e) =>
                        setTabs((prev) =>
                          prev.map((t) => (t.id === activeTab.id ? { ...t, inputUrl: e.target.value } : t))
                        )
                      }
                      placeholder="URL or search..."
                      className="flex-1 px-2.5 py-1 rounded-lg bg-black/40 text-[11px] text-white outline-none"
                    />
                    <button
                      type="submit"
                      className="px-2.5 py-1 rounded-lg text-[10px] font-bold text-black cursor-pointer"
                      style={{ background: resolvedAccentHex }}
                    >
                      Go
                    </button>
                  </form>
                  {miniBrowserNotice && (
                    <div className="mb-1.5 px-2.5 py-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 text-[10px] text-amber-200 leading-snug">
                      {miniBrowserNotice}
                    </div>
                  )}
                  {safeActiveMiniUrl ? (
                    <iframe
                      src={safeActiveMiniUrl}
                      title={activeTab.title}
                      className="flex-1 w-full rounded-xl bg-white"
                      sandbox="allow-scripts allow-forms allow-popups"
                    />
                  ) : (
                    <div className="flex-1 w-full rounded-xl bg-black/50 border border-white/10 flex items-center justify-center p-4 text-center text-[11px] text-white/65">
                      {isJa
                        ? '外部の http(s) URL を入力してください。'
                        : 'Enter an external http(s) URL to browse in isolation.'}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* CENTER COLUMN: INFO Panel (Clock, Date, Weather, Battery) */}
            <div className="lg:col-span-4 flex flex-col items-center justify-center gap-3">
              {visibleWidgets.info && (
                <div className="w-full max-w-sm rounded-3xl p-6 text-center text-white space-y-4" style={glassCardStyle}>
                  <div className="text-[11px] tracking-widest text-white/45 font-semibold">SYSTEM INFO</div>
                  <div className="text-5xl font-bold font-mono tabular-nums tracking-tight">
                    {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </div>
                  <div className="text-xs text-white/65">
                    {now.toLocaleDateString(isJa ? 'ja-JP' : 'en-US', {
                      weekday: 'long',
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric',
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <div className="rounded-2xl p-3 bg-white/[0.05] flex items-center justify-center gap-2.5">
                      <Icon name="CloudSun" size={20} style={{ color: resolvedAccentHex }} />
                      <div className="text-left">
                        <div className="text-[10px] text-white/50">{isJa ? '現在の気温' : 'Weather'}</div>
                        <div className="text-base font-bold font-mono tabular-nums">{temperature}°C</div>
                      </div>
                    </div>
                    <div className="rounded-2xl p-3 bg-white/[0.05] text-left">
                      <div className="flex items-center justify-between text-[10px] text-white/55 mb-1">
                        <span>{isJa ? 'バッテリー' : 'Battery'}</span>
                        <span className="font-mono tabular-nums">{batteryPct}%</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${batteryPct}%`,
                            background: batteryPct < 20 ? '#f43f5e' : resolvedAccentHex,
                          }}
                        />
                      </div>
                      <div className="text-[9px] text-white/45 mt-1">
                        {batteryCharging ? (isJa ? '電源接続中' : 'Charging') : isJa ? 'バッテリー駆動' : 'On Battery'}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={createOverlaySticky}
                    className="w-full py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <Icon name="StickyNote" size={14} style={{ color: resolvedAccentHex }} />
                    <span>{isJa ? '+ Liquid Glass 付箋を追加' : '+ Add Liquid Glass Sticky'}</span>
                  </button>
                </div>
              )}
            </div>

            {/* RIGHT COLUMN: Performance Monitor + Music Player */}
            <div className="lg:col-span-4 flex flex-col justify-between gap-3">
              {visibleWidgets.perf && (
                <div className="rounded-2xl p-4 text-white space-y-3" style={glassCardStyle}>
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="flex items-center gap-1.5">
                      <Icon name="Activity" size={14} style={{ color: resolvedAccentHex }} />
                      {isJa ? 'パフォーマンスモニター' : 'Performance Monitor'}
                    </span>
                    <span className="text-[10px] font-mono text-white/45">LIVE</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center font-mono tabular-nums">
                    <div className="rounded-xl p-2.5 bg-white/[0.05]">
                      <div className="text-[10px] text-white/50">FPS</div>
                      <div className="text-xl font-bold" style={{ color: resolvedAccentHex }}>
                        {fps}
                      </div>
                    </div>
                    <div className="rounded-xl p-2.5 bg-white/[0.05]">
                      <div className="text-[10px] text-white/50">MEM</div>
                      <div className="text-xl font-bold text-white">{memMb}MB</div>
                    </div>
                    <div className="rounded-xl p-2.5 bg-white/[0.05]">
                      <div className="text-[10px] text-white/50">BAT</div>
                      <div className="text-xl font-bold text-emerald-400">{batteryPct}%</div>
                    </div>
                  </div>
                </div>
              )}

              {visibleWidgets.music && (
                <div className="rounded-2xl p-4 text-white space-y-3 mt-auto" style={glassCardStyle}>
                  <div className="flex items-center gap-3">
                    {musicState.track?.artworkUrl ? (
                      <img
                        src={musicState.track.artworkUrl}
                        alt={musicState.track.title}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-xl object-cover shrink-0"
                      />
                    ) : (
                      <div
                        className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center shrink-0"
                        style={{ color: resolvedAccentHex }}
                      >
                        <Icon name="Music" size={20} fluent={false} />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold truncate">
                        {musicState.track?.title || (isJa ? '再生中の楽曲なし' : 'No Track Playing')}
                      </div>
                      <div className="text-[11px] text-white/55 truncate">
                        {musicState.track?.artist || 'Glassium Groove'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openApp('synth')}
                      className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[10px] cursor-pointer whitespace-nowrap"
                    >
                      {isJa ? '開く' : 'Open'}
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          window.dispatchEvent(new CustomEvent('glassium-media-prev'));
                          globalAudio.seek(Math.max(0, (musicState.currentTime || 0) - 15));
                        }}
                        className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/15 flex items-center justify-center cursor-pointer"
                      >
                        <Icon name="SkipBack" size={14} fluent={false} />
                      </button>
                      <button
                        type="button"
                        onClick={() => globalAudio.togglePlay()}
                        className="w-9 h-9 rounded-xl flex items-center justify-center text-black cursor-pointer"
                        style={{ background: resolvedAccentHex }}
                      >
                        <Icon name={musicState.isPlaying ? 'Pause' : 'Play'} size={15} fluent={false} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          window.dispatchEvent(new CustomEvent('glassium-media-next'));
                          globalAudio.seek((musicState.currentTime || 0) + 15);
                        }}
                        className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/15 flex items-center justify-center cursor-pointer"
                      >
                        <Icon name="SkipForward" size={14} fluent={false} />
                      </button>
                    </div>
                    <div className="flex items-center gap-2 flex-1 max-w-[150px]">
                      <Icon name="Volume2" size={13} fluent={false} className="text-white/55 shrink-0" />
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round((musicState.volume ?? 0.65) * 100)}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          globalAudio.setVolume(v / 100);
                          gameAudioEngine.update({ musicVolume: v, musicMuted: false });
                        }}
                        className="w-full h-1 rounded-full appearance-none bg-white/15 cursor-pointer"
                        style={{ accentColor: resolvedAccentHex }}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Widget Visibility Toggle Dock */}
          <div className="mx-auto mt-3 rounded-2xl px-3 py-2 flex flex-wrap items-center justify-center gap-1.5" style={glassCardStyle}>
            {WIDGET_META.map((w) => {
              const on = visibleWidgets[w.key];
              return (
                <button
                  key={w.key}
                  type="button"
                  onClick={() => setVisibleWidgets((prev) => ({ ...prev, [w.key]: !prev[w.key] }))}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium transition cursor-pointer whitespace-nowrap"
                  style={
                    on
                      ? {
                          background: `rgba(${resolvedAccentRgb}, 0.22)`,
                          color: '#ffffff',
                          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.2)',
                        }
                      : { background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.45)' }
                  }
                >
                  <Icon name={w.icon} size={13} />
                  <span>{isJa ? w.labelJa : w.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={onCloseOverlay}
              className="ml-2 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-[11px] font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              {isJa ? 'ゲームへ戻る (Shift+Tab)' : 'Resume Game'}
            </button>
          </div>
        </div>
      )}

      {/* 3. Free-Floating Liquid Glass Sticky Notes (Pinned notes stay translucent on top after overlay closes!) */}
      {visibleStickies.map((st) => (
        <div
          key={st.id}
          className="absolute z-50 w-64 rounded-2xl text-white overflow-hidden transition-opacity"
          style={{
            left: `${Math.min(st.x, 620)}px`,
            top: `${Math.min(st.y, 400)}px`,
            opacity: isOverlayOpen ? 1 : 0.72,
            background: 'linear-gradient(155deg, rgba(16,24,42,0.84), rgba(9,13,26,0.88))',
            backdropFilter: 'blur(22px) saturate(180%)',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.2), 0 16px 38px rgba(0,0,0,0.48)',
          }}
        >
          <div
            onPointerDown={(e) => handleStickyPointerDown(e, st)}
            onPointerMove={(e) => handleStickyPointerMove(e, st)}
            onPointerUp={() => {
              draggingStickyRef.current = null;
            }}
            className="px-3 py-2 flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing bg-white/[0.06]"
          >
            <span className="text-[11px] font-semibold truncate">{st.title || 'Sticky Note'}</span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => upsertSharedStickyNote({ ...st, pinnedToGame: !st.pinnedToGame })}
                className="p-1 rounded-lg hover:bg-white/15 cursor-pointer"
                style={{ color: st.pinnedToGame ? resolvedAccentHex : 'rgba(255,255,255,0.55)' }}
                title={isJa ? 'ゲーム最前面にピン留め' : 'Pin above gameplay'}
              >
                <Icon name="Pin" size={12} />
              </button>
              <button
                type="button"
                onClick={() => void handleSaveStickyToNote(st)}
                className="px-1.5 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-medium cursor-pointer"
                title={isJa ? 'Noteへ転送' : 'Save to Note'}
              >
                Note
              </button>
              <button
                type="button"
                onClick={() => removeSharedStickyNote(st.id)}
                className="p-1 rounded-lg hover:bg-rose-500/25 text-white/55 hover:text-rose-300 cursor-pointer"
              >
                <Icon name="X" size={12} />
              </button>
            </div>
          </div>
          {st.sketchThumb && (
            <img
              src={st.sketchThumb}
              alt="Sketch preview"
              className="w-full h-16 object-cover bg-black/30"
            />
          )}
          <textarea
            value={st.text}
            onChange={(e) => upsertSharedStickyNote({ ...st, text: e.target.value })}
            placeholder={isJa ? '攻略メモを入力...' : 'Write gameplay notes...'}
            className="w-full h-24 p-2.5 bg-transparent text-xs text-white/90 placeholder-white/35 resize-none outline-none leading-relaxed"
          />
        </div>
      ))}
    </>
  );
}
