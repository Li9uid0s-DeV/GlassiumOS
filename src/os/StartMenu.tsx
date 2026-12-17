import React, { useState, useMemo, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useOS } from './OSContext';
import { TASKBAR_APPS, AppId, getLocalizedAppTitle } from './types';
import { Icon } from './Icon';
import { requestAIChat } from './aiClient';

export interface StartMenuAnchor {
  x: number;
  y?: number;
  width: number;
  height?: number;
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}

interface Props {
  open: boolean;
  onClose: () => void;
  startPos?: StartMenuAnchor | null;
}

interface AppEntry {
  uid: string;
  appId: AppId;
  customId?: string;
  label: string;
  icon: string;
  isCustom?: boolean;
}

interface FileCandidate {
  name: string;
  path: string[];
  type: string;
  content?: string;
}

interface StartChatMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

const CORE_PINNED: { appId: AppId; fallback: string; icon: string }[] = [
  { appId: 'browser', fallback: 'Browser', icon: 'browser' },
  { appId: 'explorer', fallback: 'Files', icon: 'explorer' },
  { appId: 'notepad', fallback: 'Editor', icon: 'notepad' },
  { appId: 'terminal', fallback: 'Terminal', icon: 'terminal' },
  { appId: 'synth', fallback: 'Music', icon: 'synth' },
  { appId: 'entertainment', fallback: 'Entertainment', icon: 'entertainment' },
  { appId: 'game', fallback: 'Games', icon: 'game' },
  { appId: 'glassblox', fallback: 'Glassblox', icon: 'glassblox' },
  { appId: 'calendar', fallback: 'Calendar', icon: 'calendar' },
  { appId: 'weather', fallback: 'Weather', icon: 'weather' },
  { appId: 'calculator', fallback: 'Calculator', icon: 'calculator' },
  { appId: 'settings', fallback: 'Settings', icon: 'settings' },
];

const EXTRA_BUILTINS: { appId: AppId; fallback: string; icon: string }[] = [
  { appId: 'ai', fallback: 'AI Assistant', icon: 'ai' },
  { appId: 'clock', fallback: 'Clock', icon: 'clock' },
  { appId: 'studio', fallback: 'Glassium Studio', icon: 'studio' },
  { appId: 'paint', fallback: 'Spect Studio', icon: 'paint' },
  { appId: 'appstore', fallback: 'App Store', icon: 'appstore' },
  { appId: 'taskmanager', fallback: 'Task Manager', icon: 'taskmanager' },
  { appId: 'chat', fallback: 'Glassium Chat', icon: 'chat' },
  { appId: 'retrocade', fallback: 'RetroCade', icon: 'game' },
];

function flattenFileNodes(node: unknown, path: string[] = []): FileCandidate[] {
  const results: FileCandidate[] = [];
  if (!node || typeof node !== 'object') return results;
  const children = (node as { children?: unknown[] }).children;
  if (!Array.isArray(children)) return results;

  for (const rawChild of children) {
    if (!rawChild || typeof rawChild !== 'object') continue;
    const child = rawChild as {
      name?: string;
      kind?: string;
      type?: string;
      content?: string;
      children?: unknown[];
    };
    const name = typeof child.name === 'string' ? child.name : '';
    if (!name) continue;
    const nextPath = [...path, name];
    if (child.kind === 'file') {
      results.push({
        name,
        path: nextPath,
        type: child.type ?? 'text',
        content: typeof child.content === 'string' ? child.content : undefined,
      });
    } else if (child.kind === 'folder' && Array.isArray(child.children)) {
      results.push(...flattenFileNodes(child, nextPath));
    }
  }
  return results;
}

function buildBrowserDestination(raw: string): { url: string; isDirectUrl: boolean } {
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return { url: trimmed, isDirectUrl: true };
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(trimmed) && !trimmed.includes(' ')) {
    return { url: `https://${trimmed}`, isDirectUrl: true };
  }
  return {
    url: `https://html.duckduckgo.com/html/?q=${encodeURIComponent(trimmed)}`,
    isDirectUrl: false,
  };
}

/**
 * Computes fixed viewport coordinates and CSS transformOrigin directly from the clicked Start button
 * so the Start Menu always emerges cleanly from the Start button and NEVER from the screen center.
 */
function computeMenuPlacement(anchor: StartMenuAnchor | null | undefined): {
  style: React.CSSProperties;
  transformOrigin: string;
} {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const menuW = Math.min(420, vw - 24);
  const menuH = Math.min(540, vh - 88);
  const gap = 12;

  // Safe default if no button rect was captured yet: bottom-left corner (never centered)
  if (!anchor || !Number.isFinite(anchor.x)) {
    return {
      style: { position: 'fixed', left: 12, bottom: 68, width: menuW },
      transformOrigin: '24px 100%',
    };
  }

  const btnLeft = anchor.left ?? anchor.x;
  const btnWidth = Math.max(24, anchor.width || 40);
  const btnRight = anchor.right ?? btnLeft + btnWidth;
  const btnHeight = Math.max(24, anchor.height || 40);
  const btnTop = anchor.top ?? anchor.y ?? vh - 56;
  const btnBottom = anchor.bottom ?? btnTop + btnHeight;
  const btnCenterX = btnLeft + btnWidth / 2;
  const btnCenterY = btnTop + btnHeight / 2;

  const isVerticalLeft = btnLeft < vw * 0.16 && btnTop > 68 && btnBottom < vh - 68;
  const isVerticalRight = btnRight > vw * 0.84 && btnTop > 68 && btnBottom < vh - 68;
  const isTopBar = btnTop < vh * 0.35 && !isVerticalLeft && !isVerticalRight;

  if (isVerticalLeft) {
    const left = Math.min(vw - menuW - 12, Math.max(12, btnRight + gap));
    const top = Math.max(12, Math.min(vh - menuH - 12, btnTop));
    const originY = Math.max(16, Math.min(menuH - 16, btnCenterY - top));
    return {
      style: { position: 'fixed', left, top, width: menuW },
      transformOrigin: `0px ${Math.round(originY)}px`,
    };
  }

  if (isVerticalRight) {
    const left = Math.max(12, btnLeft - menuW - gap);
    const top = Math.max(12, Math.min(vh - menuH - 12, btnTop));
    const originY = Math.max(16, Math.min(menuH - 16, btnCenterY - top));
    return {
      style: { position: 'fixed', left, top, width: menuW },
      transformOrigin: `${Math.round(menuW)}px ${Math.round(originY)}px`,
    };
  }

  // Horizontal bar (Top or Bottom): align directly with the Start button's left edge (clamped to viewport)
  const left = Math.max(12, Math.min(vw - menuW - 12, btnLeft));
  const originX = Math.max(16, Math.min(menuW - 16, btnCenterX - left));

  if (isTopBar) {
    const top = Math.min(vh - menuH - 12, Math.max(12, btnBottom + gap));
    return {
      style: { position: 'fixed', left, top, width: menuW },
      transformOrigin: `${Math.round(originX)}px 0px`,
    };
  }

  // Bottom bar: open directly above the Start button
  const bottom = Math.max(12, Math.min(vh - 120, vh - btnTop + gap));
  return {
    style: { position: 'fixed', left, bottom, width: menuW },
    transformOrigin: `${Math.round(originX)}px 100%`,
  };
}

export function StartMenu({ open, onClose, startPos }: Props) {
  const {
    openApp,
    installedApps,
    launchInstalledApp,
    fileSystem,
    user,
    lockSystem,
    theme,
    language,
    setTheme,
    setShellMode,
    setWallpaper,
    setAuroraColor,
    setVolume,
    snapAllWindows5050,
    closeAllWindows,
  } = useOS();

  const isLight = theme === 'light';
  const isJa = language === 'ja';

  const [tab, setTab] = useState<'home' | 'ai'>('home');
  const [query, setQuery] = useState('');
  const [showAllApps, setShowAllApps] = useState(false);

  // Integrated AI Chat state
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [messages, setMessages] = useState<StartChatMsg[]>([]);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setShowAllApps(false);
      return;
    }
    const timer = window.setTimeout(() => {
      if (tab === 'home') searchInputRef.current?.focus();
      else chatInputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [open, tab]);

  useEffect(() => {
    if (tab === 'ai') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, chatLoading, tab]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const placement = useMemo(() => computeMenuPlacement(startPos), [startPos, open]);

  const pinnedApps = useMemo<AppEntry[]>(
    () =>
      CORE_PINNED.map((item) => ({
        uid: `pin-${item.appId}`,
        appId: item.appId,
        label: getLocalizedAppTitle(item.appId, language, item.fallback),
        icon: item.icon,
      })),
    [language]
  );

  const allApps = useMemo<AppEntry[]>(() => {
    const seen = new Set<string>();
    const list: AppEntry[] = [];

    const addBuiltIn = (appId: AppId, fallback: string, icon: string) => {
      if (seen.has(appId)) return;
      seen.add(appId);
      list.push({
        uid: `app-${appId}`,
        appId,
        label: getLocalizedAppTitle(appId, language, fallback),
        icon,
      });
    };

    CORE_PINNED.forEach((a) => addBuiltIn(a.appId, a.fallback, a.icon));
    EXTRA_BUILTINS.forEach((a) => addBuiltIn(a.appId, a.fallback, a.icon));
    TASKBAR_APPS.forEach((a) => addBuiltIn(a.appId, a.label, a.icon));

    if (Array.isArray(installedApps)) {
      installedApps.forEach((inst, idx) => {
        if (!inst || typeof inst !== 'object') return;
        const id = String(inst.id || inst.appId || `custom-${idx}`);
        const appId = String(inst.appId || inst.id || 'browser') as AppId;
        if (seen.has(id)) return;
        seen.add(id);
        list.push({
          uid: `inst-${id}`,
          appId,
          customId: id,
          label: getLocalizedAppTitle(appId, language, String(inst.name || id)),
          icon: String(inst.icon || appId || 'browser'),
          isCustom: true,
        });
      });
    }

    return list.sort((a, b) => a.label.localeCompare(b.label, isJa ? 'ja' : 'en'));
  }, [installedApps, language, isJa]);

  const allFiles = useMemo<FileCandidate[]>(() => flattenFileNodes(fileSystem), [fileSystem]);

  const trimmedQuery = query.trim();

  const matchedApps = useMemo(() => {
    if (!trimmedQuery) return [];
    const q = trimmedQuery.toLowerCase();
    return allApps
      .filter((a) => a.label.toLowerCase().includes(q) || a.appId.toLowerCase().includes(q))
      .slice(0, 5);
  }, [trimmedQuery, allApps]);

  const matchedFiles = useMemo(() => {
    if (!trimmedQuery) return allFiles.slice(0, 3);
    const q = trimmedQuery.toLowerCase();
    return allFiles
      .filter((f) => f.name.toLowerCase().includes(q) || f.path.join('/').toLowerCase().includes(q))
      .slice(0, 4);
  }, [trimmedQuery, allFiles]);

  const launchAppEntry = (entry: AppEntry) => {
    if (entry.isCustom && entry.customId) {
      launchInstalledApp(entry.customId);
    } else {
      openApp(entry.appId);
    }
    onClose();
  };

  const openFileCandidate = (file: FileCandidate) => {
    const lower = file.name.toLowerCase();
    const isTextLike =
      file.type === 'text' ||
      /\.(md|txt|json|js|ts|tsx|css|html|csv|log)$/i.test(lower);

    if (isTextLike) {
      openApp('notepad', {
        fileName: file.name,
        content: file.content ?? '',
        filePath: file.path,
      });
    } else {
      openApp('explorer', { folderPath: file.path.slice(0, -1) });
    }
    onClose();
  };

  const launchBrowserSearch = (rawTerm: string) => {
    const clean = rawTerm.trim();
    if (!clean) return;
    const { url } = buildBrowserDestination(clean);
    openApp('browser', { url });
    onClose();
  };

  const sendToAIChat = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || chatLoading) return;

    const userEntry: StartChatMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: clean,
    };

    const nextHistory = [...messages, userEntry].map((m) => ({
      role: m.role,
      content: m.text,
    }));

    setMessages((prev) => [...prev, userEntry]);
    setChatInput('');
    setChatLoading(true);

    try {
      const res = await requestAIChat({
        message: clean,
        history: nextHistory.slice(-8),
      });

      const act = res.action || res.osAction;
      if (act?.type) {
        const target = String(act.target ?? act.value ?? '');
        if (act.type === 'open_app' || act.type === 'open') {
          openApp(target as AppId);
        } else if (act.type === 'set_theme' || act.type === 'theme') {
          if (target === 'light' || target === 'dark') setTheme(target);
        } else if (act.type === 'set_shell' || act.type === 'shell') {
          setShellMode(target as Parameters<typeof setShellMode>[0]);
        } else if (act.type === 'set_wallpaper' || act.type === 'wallpaper') {
          setWallpaper(target as Parameters<typeof setWallpaper>[0]);
        } else if (act.type === 'set_aurora') {
          setWallpaper('live2d');
          setAuroraColor(target as Parameters<typeof setAuroraColor>[0]);
        } else if (act.type === 'set_volume' || act.type === 'volume') {
          const v = Number(target);
          if (Number.isFinite(v)) setVolume(Math.max(0, Math.min(100, v)));
        } else if (act.type === 'lock_screen' || act.type === 'lock') {
          onClose();
          lockSystem();
        } else if (act.type === 'snap_windows') {
          snapAllWindows5050();
        } else if (act.type === 'close_all') {
          closeAllWindows();
        }
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.reply || (isJa ? '応答を受け取りました。' : 'Response received.'),
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: isJa ? '応答の取得に失敗しました。' : 'Could not fetch AI response.',
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  const askAIFromSearch = (q: string) => {
    setTab('ai');
    setQuery('');
    void sendToAIChat(q);
  };

  const browserDest = trimmedQuery ? buildBrowserDestination(trimmedQuery) : null;
  const subtleDivider = isLight ? 'border-slate-900/10' : 'border-white/12';
  const subtleSurface = isLight
    ? 'bg-slate-900/[0.06] hover:bg-slate-900/[0.11]'
    : 'bg-white/[0.08] hover:bg-white/[0.15]';
  const inputBg = isLight
    ? 'bg-white/45 border-slate-900/15 placeholder:text-slate-600/70'
    : 'bg-white/[0.09] border-white/18 placeholder:text-white/55';

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Click-outside dismiss layer */}
          <div className="fixed inset-0 z-[5150]" onClick={onClose} />

          <motion.div
            key="start-menu-flat-glass"
            initial={{ opacity: 0, scale: 0.88 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.72 }}
            style={{
              ...placement.style,
              transformOrigin: placement.transformOrigin,
            }}
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-menu z-[5250] overflow-hidden select-none"
          >
            <div className="flex flex-col max-h-[min(540px,calc(100vh-88px))] p-5 gap-4">
              {/* Top Minimal Mode Switcher */}
              <div className="flex items-center justify-between gap-2">
                <div
                  className={`inline-flex p-0.5 rounded-xl border ${
                    isLight ? 'bg-slate-900/[0.06] border-slate-900/10' : 'bg-white/[0.07] border-white/12'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setTab('home')}
                    className={`px-3 py-1 rounded-[9px] text-xs font-semibold transition cursor-pointer ${
                      tab === 'home'
                        ? isLight
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'bg-white/20 text-white'
                        : 'opacity-65 hover:opacity-100'
                    }`}
                  >
                    {isJa ? 'メニュー' : 'Menu'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('ai')}
                    className={`px-3 py-1 rounded-[9px] text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer ${
                      tab === 'ai'
                        ? isLight
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'bg-white/20 text-white'
                        : 'opacity-65 hover:opacity-100'
                    }`}
                  >
                    <Icon name="Sparkles" size={12} fluent={false} />
                    <span>{isJa ? 'AI チャット' : 'AI Chat'}</span>
                  </button>
                </div>

                {tab === 'ai' && messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setMessages([])}
                    className="text-[11px] opacity-60 hover:opacity-100 transition cursor-pointer"
                  >
                    {isJa ? 'クリア' : 'Clear'}
                  </button>
                )}
              </div>

              {/* ================= TAB 1: SIMPLE FLAT HOME & UNIFIED SEARCH ================= */}
              {tab === 'home' ? (
                <>
                  {/* Unified Search Bar (Apps + Files + Browser + AI) */}
                  <div className={`flex items-center gap-2.5 px-3.5 h-10 rounded-2xl border transition ${inputBg}`}>
                    <Icon name="Search" size={15} fluent={false} className="opacity-70 shrink-0" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && trimmedQuery) {
                          if (matchedApps.length > 0) {
                            launchAppEntry(matchedApps[0]);
                          } else if (matchedFiles.length > 0) {
                            openFileCandidate(matchedFiles[0]);
                          } else {
                            launchBrowserSearch(trimmedQuery);
                          }
                        }
                      }}
                      placeholder={
                        isJa ? 'アプリ・ファイル・Web検索...' : 'Search apps, files, or web...'
                      }
                      className="flex-1 bg-transparent text-xs outline-none min-w-0"
                    />
                    {query && (
                      <button
                        type="button"
                        onClick={() => setQuery('')}
                        className="opacity-60 hover:opacity-100 cursor-pointer"
                      >
                        <Icon name="X" size={13} fluent={false} />
                      </button>
                    )}
                  </div>

                  {/* Body Scroll Area */}
                  <div className="flex-1 overflow-y-auto no-scrollbar space-y-4 min-h-0">
                    {trimmedQuery ? (
                      /* ---- LIVE UNIFIED SEARCH RESULTS ---- */
                      <div className="space-y-3.5">
                        {matchedApps.length > 0 && (
                          <div className="space-y-1">
                            <div className="text-[11px] font-medium opacity-55 px-1">
                              {isJa ? 'アプリ' : 'Apps'}
                            </div>
                            <div className="space-y-0.5">
                              {matchedApps.map((app) => (
                                <button
                                  key={app.uid}
                                  type="button"
                                  onClick={() => launchAppEntry(app)}
                                  className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-left transition cursor-pointer ${
                                    isLight ? 'hover:bg-slate-900/8' : 'hover:bg-white/12'
                                  }`}
                                >
                                  <Icon name={app.icon} size={24} />
                                  <span className="text-xs font-semibold truncate">{app.label}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {matchedFiles.length > 0 && (
                          <div className="space-y-1">
                            <div className="text-[11px] font-medium opacity-55 px-1">
                              {isJa ? 'ファイル候補' : 'Files'}
                            </div>
                            <div className="space-y-0.5">
                              {matchedFiles.map((file) => (
                                <button
                                  key={file.path.join('/')}
                                  type="button"
                                  onClick={() => openFileCandidate(file)}
                                  className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl text-left transition cursor-pointer ${
                                    isLight ? 'hover:bg-slate-900/8' : 'hover:bg-white/12'
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <Icon name="FileText" size={15} fluent={false} className="opacity-75 shrink-0" />
                                    <span className="text-xs font-medium truncate">{file.name}</span>
                                  </div>
                                  <span className="text-[10px] opacity-50 truncate max-w-[120px]">
                                    {file.path.slice(0, -1).join('/') || '/'}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Integrated Browser Web Search & AI Chat Actions */}
                        <div className={`pt-2.5 border-t space-y-1.5 ${subtleDivider}`}>
                          <button
                            type="button"
                            onClick={() => launchBrowserSearch(trimmedQuery)}
                            className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-left transition cursor-pointer ${subtleSurface}`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Icon name="Globe" size={15} fluent={false} className="text-sky-400 shrink-0" />
                              <span className="text-xs font-medium truncate">
                                {browserDest?.isDirectUrl
                                  ? isJa
                                    ? `「${trimmedQuery}」をブラウザで開く`
                                    : `Open "${trimmedQuery}" in Browser`
                                  : isJa
                                  ? `「${trimmedQuery}」をブラウザで検索`
                                  : `Search "${trimmedQuery}" in Browser`}
                              </span>
                            </div>
                            <Icon name="ArrowUpRight" size={13} fluent={false} className="opacity-55 shrink-0" />
                          </button>

                          <button
                            type="button"
                            onClick={() => askAIFromSearch(trimmedQuery)}
                            className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-left transition cursor-pointer ${subtleSurface}`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Icon name="Sparkles" size={15} fluent={false} className="text-violet-300 shrink-0" />
                              <span className="text-xs font-medium truncate">
                                {isJa
                                  ? `「${trimmedQuery}」を AI に聞く`
                                  : `Ask AI about "${trimmedQuery}"`}
                              </span>
                            </div>
                            <Icon name="ArrowRight" size={13} fluent={false} className="opacity-55 shrink-0" />
                          </button>
                        </div>
                      </div>
                    ) : showAllApps ? (
                      /* ---- CLEAN FLAT ALL APPS LIST ---- */
                      <div className="space-y-2">
                        <div className="flex items-center justify-between px-1">
                          <span className="text-[11px] font-medium opacity-55">
                            {isJa ? 'すべてのアプリ' : 'All Apps'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowAllApps(false)}
                            className="text-[11px] font-medium opacity-70 hover:opacity-100 cursor-pointer"
                          >
                            {isJa ? '戻る' : 'Back'}
                          </button>
                        </div>
                        <div className="space-y-0.5">
                          {allApps.map((app) => (
                            <button
                              key={app.uid}
                              type="button"
                              onClick={() => launchAppEntry(app)}
                              className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-left transition cursor-pointer ${
                                isLight ? 'hover:bg-slate-900/8' : 'hover:bg-white/12'
                              }`}
                            >
                              <Icon name={app.icon} size={22} />
                              <span className="text-xs font-medium truncate">{app.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      /* ---- CLEAN FLAT PINNED GRID + FILE CANDIDATES ---- */
                      <>
                        <div className="space-y-2">
                          <div className="flex items-center justify-between px-1">
                            <span className="text-[11px] font-medium opacity-55">
                              {isJa ? 'アプリ' : 'Apps'}
                            </span>
                            <button
                              type="button"
                              onClick={() => setShowAllApps(true)}
                              className="text-[11px] font-medium opacity-65 hover:opacity-100 cursor-pointer"
                            >
                              {isJa ? 'すべて ›' : 'All ›'}
                            </button>
                          </div>

                          <div className="grid grid-cols-4 gap-1">
                            {pinnedApps.map((app) => (
                              <button
                                key={app.uid}
                                type="button"
                                onClick={() => launchAppEntry(app)}
                                className={`flex flex-col items-center justify-center gap-1.5 py-2.5 px-1.5 rounded-2xl transition cursor-pointer ${
                                  isLight ? 'hover:bg-slate-900/8' : 'hover:bg-white/12'
                                }`}
                              >
                                <Icon name={app.icon} size={28} />
                                <span className="text-[11px] font-medium truncate w-full text-center">
                                  {app.label}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>

                        {matchedFiles.length > 0 && (
                          <div className={`pt-3 border-t space-y-1.5 ${subtleDivider}`}>
                            <div className="text-[11px] font-medium opacity-55 px-1">
                              {isJa ? 'ファイル候補' : 'Files'}
                            </div>
                            <div className="space-y-0.5">
                              {matchedFiles.map((file) => (
                                <button
                                  key={file.path.join('/')}
                                  type="button"
                                  onClick={() => openFileCandidate(file)}
                                  className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl text-left transition cursor-pointer ${
                                    isLight ? 'hover:bg-slate-900/8' : 'hover:bg-white/12'
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <Icon name="FileText" size={14} fluent={false} className="opacity-70 shrink-0" />
                                    <span className="text-xs font-medium truncate">{file.name}</span>
                                  </div>
                                  <span className="text-[10px] opacity-50 truncate max-w-[110px]">
                                    {file.path.slice(0, -1).join('/') || '/'}
                                  </span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </>
              ) : (
                /* ================= TAB 2: INTEGRATED SIMPLE AI CHAT ================= */
                <div className="flex flex-col flex-1 min-h-[300px] max-h-[360px] gap-3">
                  <div className="flex-1 overflow-y-auto no-scrollbar space-y-2.5 pr-0.5">
                    {messages.length === 0 ? (
                      <div className="h-full flex flex-col justify-center items-center text-center gap-3 py-6">
                        <div className="text-xs font-medium opacity-75">
                          {isJa
                            ? '質問や OS 操作をそのまま入力できます'
                            : 'Ask anything or run OS commands'}
                        </div>
                        <div className="flex flex-wrap justify-center gap-1.5">
                          {(isJa
                            ? ['ブラウザを開いて', 'ライトモードにして', '音量を50にして']
                            : ['Open Browser', 'Switch to light mode', 'Set volume to 50']
                          ).map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => void sendToAIChat(preset)}
                              className="liquid-glass-menu-btn px-3 py-1.5 text-[11px]"
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      messages.map((m) => (
                        <div
                          key={m.id}
                          className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                              m.role === 'user'
                                ? isLight
                                  ? 'bg-slate-900/15 font-medium'
                                  : 'bg-white/20 font-medium'
                                : isLight
                                ? 'bg-white/55'
                                : 'bg-white/[0.08]'
                            }`}
                          >
                            {m.text}
                          </div>
                        </div>
                      ))
                    )}

                    {chatLoading && (
                      <div className="flex justify-start">
                        <div className="rounded-2xl px-3.5 py-2 text-xs opacity-65 bg-white/[0.08]">
                          {isJa ? '考え中...' : 'Thinking...'}
                        </div>
                      </div>
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  {/* Clean Flat Chat Input */}
                  <div className="flex items-center gap-2">
                    <input
                      ref={chatInputRef}
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void sendToAIChat(chatInput);
                        }
                      }}
                      placeholder={isJa ? 'AI にメッセージ...' : 'Message AI...'}
                      className={`flex-1 h-9 px-3.5 rounded-xl border text-xs outline-none ${inputBg}`}
                    />
                    <button
                      type="button"
                      disabled={chatLoading || !chatInput.trim()}
                      onClick={() => void sendToAIChat(chatInput)}
                      className="liquid-glass-menu-btn h-9 px-3.5 text-xs disabled:opacity-40 whitespace-nowrap"
                    >
                      {isJa ? '送信' : 'Send'}
                    </button>
                  </div>
                </div>
              )}

              {/* Minimal Flat Footer */}
              <div className={`pt-3 border-t flex items-center justify-between gap-2 ${subtleDivider}`}>
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-white/10 border border-sky-400/70 flex items-center justify-center shrink-0">
                    <Icon name="User" size={14} fluent={false} className="text-sky-400" />
                  </div>
                  <div className="min-w-0 leading-tight">
                    <div className="text-xs font-semibold truncate">
                      {user?.username || 'Glassium User'}
                    </div>
                    <div className="text-[10px] opacity-60 truncate">GlassiumOS 6</div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      openApp('settings');
                      onClose();
                    }}
                    title={isJa ? '設定' : 'Settings'}
                    className={`w-8 h-8 rounded-xl flex items-center justify-center transition cursor-pointer ${
                      isLight ? 'hover:bg-slate-900/10' : 'hover:bg-white/14'
                    }`}
                  >
                    <Icon name="Settings" size={15} fluent={false} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      lockSystem();
                    }}
                    title={isJa ? 'ロック' : 'Lock'}
                    className={`w-8 h-8 rounded-xl flex items-center justify-center transition cursor-pointer ${
                      isLight ? 'hover:bg-slate-900/10' : 'hover:bg-white/14'
                    }`}
                  >
                    <Icon name="Lock" size={15} fluent={false} />
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
