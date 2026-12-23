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
 * so the wide Start Menu always emerges cleanly from the Start button and NEVER from the screen center.
 */
function computeMenuPlacement(anchor: StartMenuAnchor | null | undefined): {
  style: React.CSSProperties;
  transformOrigin: string;
} {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const menuW = Math.min(760, vw - 24);
  const menuH = Math.min(540, vh - 84);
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

  const isVerticalLeft = btnLeft < vw * 0.16 && btnTop > 64 && btnBottom < vh - 64;
  const isVerticalRight = btnRight > vw * 0.84 && btnTop > 64 && btnBottom < vh - 64;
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

  // Horizontal bar (Top or Bottom): anchor left edge to the Start button (clamped to viewport)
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
    shellMode,
    uiStyle,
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
  const isGen1 = shellMode === 'windows' && uiStyle === 'glassium';
  const isWin10Skin = shellMode === 'windows10';
  const isWin11Skin = shellMode === 'windows11';
  const isDeXSkin = shellMode === 'dex';
  const isChromeOSSkin = shellMode === 'chromeos';

  const [query, setQuery] = useState('');
  const [showAllApps, setShowAllApps] = useState(false);

  // Side-by-side Integrated AI Chat state (always visible next to the menu)
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [messages, setMessages] = useState<StartChatMsg[]>([]);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setShowAllApps(false);
      return;
    }
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, chatLoading]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const placement = useMemo(() => computeMenuPlacement(startPos), [startPos]);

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
    const map = new Map<string, AppEntry>();
    for (const item of CORE_PINNED) {
      map.set(item.appId, {
        uid: `core-${item.appId}`,
        appId: item.appId,
        label: getLocalizedAppTitle(item.appId, language, item.fallback),
        icon: item.icon,
      });
    }
    for (const item of TASKBAR_APPS) {
      if (!map.has(item.appId)) {
        map.set(item.appId, {
          uid: `tb-${item.appId}`,
          appId: item.appId,
          label: getLocalizedAppTitle(item.appId, language, item.label),
          icon: item.appId,
        });
      }
    }
    for (const item of EXTRA_BUILTINS) {
      if (!map.has(item.appId)) {
        map.set(item.appId, {
          uid: `extra-${item.appId}`,
          appId: item.appId,
          label: getLocalizedAppTitle(item.appId, language, item.fallback),
          icon: item.icon,
        });
      }
    }
    const list: AppEntry[] = Array.from(map.values());
    for (const custom of installedApps) {
      const cid = custom.id || custom.appId;
      if (!cid || map.has(cid)) continue;
      list.push({
        uid: `custom-${cid}`,
        appId: custom.appId as AppId,
        customId: cid,
        label: custom.name,
        icon: custom.icon || 'Sparkles',
        isCustom: true,
      });
    }
    return list;
  }, [installedApps, language]);

  const allFiles = useMemo<FileCandidate[]>(() => flattenFileNodes(fileSystem), [fileSystem]);

  const trimmedQuery = query.trim();
  const lowerQuery = trimmedQuery.toLowerCase();

  const matchedApps = useMemo(() => {
    if (!lowerQuery) return [];
    return allApps
      .filter(
        (a) =>
          a.label.toLowerCase().includes(lowerQuery) ||
          a.appId.toLowerCase().includes(lowerQuery)
      )
      .slice(0, 6);
  }, [allApps, lowerQuery]);

  const matchedFiles = useMemo(() => {
    if (!lowerQuery) return allFiles.slice(0, 4);
    return allFiles
      .filter(
        (f) =>
          f.name.toLowerCase().includes(lowerQuery) ||
          f.path.join('/').toLowerCase().includes(lowerQuery)
      )
      .slice(0, 5);
  }, [allFiles, lowerQuery]);

  const launchAppEntry = (entry: AppEntry) => {
    if (entry.isCustom && entry.customId) {
      launchInstalledApp(entry.customId);
    } else {
      openApp(entry.appId);
    }
    onClose();
  };

  const openFileCandidate = (file: FileCandidate) => {
    if (typeof file.content === 'string') {
      openApp('notepad', {
        title: file.name,
        payload: { fileName: file.name, content: file.content },
      });
    } else {
      openApp('explorer', {
        payload: { folderPath: file.path.slice(0, -1) },
      });
    }
    onClose();
  };

  const launchBrowserSearch = (raw: string) => {
    const dest = buildBrowserDestination(raw);
    openApp('browser', { payload: { url: dest.url } });
    onClose();
  };

  const executeOSAction = (act: { type?: string; target?: unknown; value?: unknown } | undefined) => {
    if (!act?.type) return;
    const target = String(act.target ?? act.value ?? '');
    if (act.type === 'open_app' || act.type === 'open') {
      openApp(target as AppId);
    } else if (act.type === 'set_shell' || act.type === 'shell') {
      setShellMode(target as Parameters<typeof setShellMode>[0]);
    } else if (act.type === 'set_theme' || act.type === 'theme') {
      if (target === 'light' || target === 'dark') setTheme(target);
    } else if (act.type === 'set_wallpaper' || act.type === 'wallpaper') {
      setWallpaper(target as Parameters<typeof setWallpaper>[0]);
    } else if (act.type === 'set_aurora') {
      setWallpaper('live2d');
      setAuroraColor(target as Parameters<typeof setAuroraColor>[0]);
    } else if (act.type === 'set_volume' || act.type === 'volume') {
      const v = Number(target);
      if (Number.isFinite(v)) setVolume(Math.max(0, Math.min(100, v)));
    } else if (act.type === 'lock_screen' || act.type === 'lock') {
      lockSystem();
    } else if (act.type === 'snap_windows') {
      snapAllWindows5050();
    } else if (act.type === 'close_all') {
      closeAllWindows();
    }
  };

  const sendToAIChat = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || chatLoading) return;
    const userMsg: StartChatMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: clean,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setChatInput('');
    setChatLoading(true);
    try {
      const res = await requestAIChat({
        message: clean,
        history: nextHistory.slice(-8).map((m) => ({
          role: m.role,
          content: m.text,
        })),
      });
      executeOSAction(res.action || res.osAction);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.reply,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text: isJa
            ? 'AI からの応答を取得できませんでした。もう一度お試しください。'
            : 'Could not reach AI right now. Please try again.',
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || !trimmedQuery) return;
    e.preventDefault();
    if (matchedApps.length > 0) {
      launchAppEntry(matchedApps[0]);
    } else if (matchedFiles.length > 0) {
      openFileCandidate(matchedFiles[0]);
    } else {
      launchBrowserSearch(trimmedQuery);
    }
  };

  const subtleDivider = isLight ? 'border-slate-900/12' : 'border-white/14';
  const inputBg = isLight
    ? 'bg-white/80 border-slate-900/16 text-slate-900 placeholder:text-slate-600'
    : 'bg-slate-900/65 border-white/18 text-slate-100 placeholder:text-slate-300/75';
  const cardTileBg = isLight
    ? 'bg-white/62 hover:bg-white/85 border border-slate-900/8'
    : 'bg-slate-900/48 hover:bg-slate-800/70 border border-white/10';
  const labelMuted = isLight ? 'text-slate-700' : 'text-slate-200/85';
  const subTextMuted = isLight ? 'text-slate-600' : 'text-slate-300/75';

  const browserDest = trimmedQuery ? buildBrowserDestination(trimmedQuery) : null;

  return (
    <AnimatePresence>
      {open && (
        <>
          {/* Click-outside dismiss backdrop */}
          <div className="fixed inset-0 z-[690]" onClick={onClose} />

          {/* Wide Side-by-Side Liquid Glass Start Menu (always anchored to Start button coordinates) */}
          <motion.div
            key="glassium-start-menu"
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.72 }}
            style={{
              ...placement.style,
              transformOrigin: placement.transformOrigin,
            }}
            className={`liquid-glass-menu z-[720] select-none overflow-hidden ${
              isWin10Skin
                ? '!rounded-none border border-sky-400/35 !bg-[#11151f]/95 shadow-[0_24px_60px_rgba(0,0,0,0.72)]'
                : isGen1
                ? 'border border-cyan-300/35 shadow-[0_24px_64px_rgba(6,182,212,0.22),inset_0_1px_0_rgba(165,243,252,0.45)]'
                : isDeXSkin
                ? '!rounded-3xl border border-blue-400/25 !bg-[#0f1422]/90'
                : isChromeOSSkin
                ? '!rounded-3xl border border-white/20 !bg-[#161a24]/92'
                : ''
            }`}
          >
            {/* Skin-Specific Top Accent Strip (Glasispect Gen 1 / Win10 / Win11 / DeX / ChromeOS) */}
            {(isGen1 || isWin10Skin || isWin11Skin || isDeXSkin || isChromeOSSkin) && (
              <div
                className={`px-4 py-1.5 flex items-center justify-between text-[10.5px] font-semibold border-b ${subtleDivider} ${
                  isGen1
                    ? 'bg-gradient-to-r from-cyan-500/20 via-sky-500/12 to-indigo-500/18 text-cyan-200'
                    : isWin10Skin
                    ? 'bg-[#0078d7]/25 text-sky-200 tracking-wide uppercase'
                    : isDeXSkin
                    ? 'bg-blue-500/15 text-blue-200'
                    : isChromeOSSkin
                    ? 'bg-white/[0.06] text-slate-200'
                    : isLight
                    ? 'bg-white/40 text-slate-700'
                    : 'bg-white/[0.04] text-slate-200'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isGen1
                        ? 'bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.9)]'
                        : isWin10Skin
                        ? 'bg-sky-400 rounded-none'
                        : isDeXSkin
                        ? 'bg-blue-400'
                        : 'bg-sky-300'
                    }`}
                  />
                  {isGen1
                    ? isJa
                      ? 'Glasispect UI 初代 · クラシックスタート'
                      : 'Glasispect UI Gen 1 · Classic Start'
                    : isWin10Skin
                    ? 'Windows 10 Start · Live Tiles'
                    : isWin11Skin
                    ? 'Windows 11 Start'
                    : isDeXSkin
                    ? 'Samsung DeX · App Launcher'
                    : 'ChromeOS Launcher'}
                </span>
                <span className="opacity-70 font-mono text-[9.5px]">GlassiumOS 6 U1</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row max-h-[min(590px,calc(100vh-100px))]">
              {/* ================= LEFT COLUMN: SEARCH + APPS + FILES + FOOTER ================= */}
              <div className="flex-[1.22] min-w-0 flex flex-col p-4 gap-3.5">
                {/* Unified Search Bar (Apps + Files + Browser Web Search) */}
                <div
                  className={`flex items-center gap-2.5 h-10 px-3.5 border transition ${inputBg} ${
                    isWin10Skin
                      ? 'rounded-sm'
                      : isChromeOSSkin || isWin11Skin
                      ? 'rounded-full'
                      : 'rounded-2xl'
                  }`}
                >
                  <Icon
                    name="Search"
                    size={15}
                    fluent={false}
                    className={isLight ? 'text-slate-600 shrink-0' : 'text-slate-200 shrink-0'}
                  />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={handleSearchKeyDown}
                    placeholder={
                      isJa
                        ? 'アプリ・ファイル・Web を検索...'
                        : 'Search apps, files, or web...'
                    }
                    className="flex-1 bg-transparent text-xs font-medium outline-none min-w-0"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      className="opacity-70 hover:opacity-100 p-0.5 cursor-pointer"
                      aria-label={isJa ? 'クリア' : 'Clear'}
                    >
                      <Icon name="X" size={14} fluent={false} />
                    </button>
                  )}
                </div>

                {/* Main Scrollable Content Area (visible glass scrollbar so scrollability is clear) */}
                <div className="relative flex-1 min-h-0 flex flex-col">
                <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar space-y-3.5 pr-1.5 pb-4 max-h-[410px]">
                  {trimmedQuery ? (
                    /* ---- UNIFIED SEARCH RESULTS ---- */
                    <div className="space-y-3">
                      {matchedApps.length > 0 && (
                        <div className="space-y-1.5">
                          <div className={`text-[11px] font-semibold px-1 ${labelMuted}`}>
                            {isJa ? 'アプリ' : 'Apps'}
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            {matchedApps.map((app) => (
                              <button
                                key={app.uid}
                                type="button"
                                onClick={() => launchAppEntry(app)}
                                className={`flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition cursor-pointer ${cardTileBg}`}
                              >
                                <Icon name={app.icon} size={22} />
                                <span className="text-xs font-semibold truncate">{app.label}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {matchedFiles.length > 0 && (
                        <div className="space-y-1.5">
                          <div className={`text-[11px] font-semibold px-1 ${labelMuted}`}>
                            {isJa ? 'ファイル候補' : 'Files'}
                          </div>
                          <div className="space-y-1">
                            {matchedFiles.map((file) => (
                              <button
                                key={file.path.join('/')}
                                type="button"
                                onClick={() => openFileCandidate(file)}
                                className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition cursor-pointer ${cardTileBg}`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <Icon
                                    name="FileText"
                                    size={14}
                                    fluent={false}
                                    className="opacity-80 shrink-0"
                                  />
                                  <span className="text-xs font-medium truncate">{file.name}</span>
                                </div>
                                <span className={`text-[10px] truncate max-w-[110px] ${subTextMuted}`}>
                                  {file.path.slice(0, -1).join('/') || '/'}
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Integrated Browser Web Search & Side-by-Side AI Send */}
                      <div className={`pt-2.5 border-t space-y-1.5 ${subtleDivider}`}>
                        <button
                          type="button"
                          onClick={() => launchBrowserSearch(trimmedQuery)}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-left transition cursor-pointer ${cardTileBg}`}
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
                          <Icon name="ArrowUpRight" size={13} fluent={false} className="opacity-70 shrink-0" />
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const prompt = trimmedQuery;
                            setQuery('');
                            void sendToAIChat(prompt);
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-left transition cursor-pointer ${cardTileBg}`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Icon name="Sparkles" size={15} fluent={false} className="text-violet-300 shrink-0" />
                            <span className="text-xs font-medium truncate">
                              {isJa
                                ? `「${trimmedQuery}」を右の AI に聞く`
                                : `Ask AI about "${trimmedQuery}"`}
                            </span>
                          </div>
                          <Icon name="ArrowRight" size={13} fluent={false} className="opacity-70 shrink-0" />
                        </button>
                      </div>
                    </div>
                  ) : showAllApps ? (
                    /* ---- CLEAN FLAT ALL APPS LIST ---- */
                    <div className="space-y-2">
                      <div className="flex items-center justify-between px-1">
                        <span className={`text-[11px] font-semibold ${labelMuted}`}>
                          {isJa ? 'すべてのアプリ' : 'All Apps'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowAllApps(false)}
                          className="liquid-glass-menu-btn px-2.5 py-1 text-[11px]"
                        >
                          {isJa ? '戻る' : 'Back'}
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {allApps.map((app) => (
                          <button
                            key={app.uid}
                            type="button"
                            onClick={() => launchAppEntry(app)}
                            className={`flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition cursor-pointer ${cardTileBg}`}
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
                          <span className={`text-[11px] font-semibold ${labelMuted}`}>
                            {isJa ? 'アプリ' : 'Apps'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowAllApps(true)}
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-lg transition cursor-pointer ${cardTileBg}`}
                          >
                            {isJa ? 'すべて ›' : 'All ›'}
                          </button>
                        </div>

                        <div className="grid grid-cols-4 gap-1.5">
                          {pinnedApps.map((app, idx) => {
                            const win10TilePalette = [
                              'bg-[#0078d7]/85 hover:bg-[#1084e0] border-sky-300/30 text-white',
                              'bg-[#008272]/85 hover:bg-[#009684] border-teal-300/30 text-white',
                              'bg-[#5c2d91]/85 hover:bg-[#6d39a8] border-purple-300/30 text-white',
                              'bg-[#d83b01]/85 hover:bg-[#e64a12] border-orange-300/30 text-white',
                            ];
                            return (
                              <button
                                key={app.uid}
                                type="button"
                                title={app.label}
                                onClick={() => launchAppEntry(app)}
                                className={`flex flex-col items-center justify-start gap-1.5 py-2.5 px-1 transition cursor-pointer ${
                                  isWin10Skin
                                    ? `rounded-sm border ${win10TilePalette[idx % win10TilePalette.length]}`
                                    : isGen1
                                    ? `rounded-xl ${cardTileBg} hover:border-cyan-300/45 hover:shadow-[0_0_16px_rgba(34,211,238,0.2)]`
                                    : `rounded-2xl ${cardTileBg}`
                                }`}
                              >
                                <Icon name={app.icon} size={28} />
                                <span className="text-[10.5px] leading-tight font-semibold line-clamp-2 [word-break:keep-all] [overflow-wrap:anywhere] w-full text-center">
                                  {app.label}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {matchedFiles.length > 0 && (
                        <div className={`pt-3 border-t space-y-1.5 ${subtleDivider}`}>
                          <div className="flex items-center justify-between px-1">
                            <span className={`text-[11px] font-semibold ${labelMuted}`}>
                              {isJa ? `ファイル候補 (${matchedFiles.length})` : `Files (${matchedFiles.length})`}
                            </span>
                            <span className={`text-[10px] ${subTextMuted}`}>
                              {isJa ? 'スクロール可' : 'Scrollable'}
                            </span>
                          </div>
                          <div className="grid grid-cols-1 gap-1">
                            {matchedFiles.map((file) => (
                              <button
                                key={file.path.join('/')}
                                type="button"
                                onClick={() => openFileCandidate(file)}
                                className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition cursor-pointer ${cardTileBg}`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <Icon
                                    name="FileText"
                                    size={14}
                                    fluent={false}
                                    className="opacity-80 shrink-0"
                                  />
                                  <span className="text-xs font-medium truncate">{file.name}</span>
                                </div>
                                <span className={`text-[10px] truncate max-w-[110px] ${subTextMuted}`}>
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
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t ${
                    isLight ? 'from-white/70 to-transparent' : 'from-slate-950/65 to-transparent'
                  }`}
                />
                </div>

                {/* Minimal Flat Footer */}
                <div className={`pt-2.5 border-t flex items-center justify-between gap-2 ${subtleDivider}`}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-full border border-sky-400/70 flex items-center justify-center shrink-0 ${
                        isLight ? 'bg-white/80' : 'bg-slate-900/70'
                      }`}
                    >
                      <Icon name="User" size={14} fluent={false} className="text-sky-400" />
                    </div>
                    <div className="min-w-0 leading-tight">
                      <div className="text-xs font-semibold truncate">
                        {user?.name || 'Glassium User'}
                      </div>
                      <div className={`text-[10px] truncate ${subTextMuted}`}>GlassiumOS 6</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        openApp('settings');
                        onClose();
                      }}
                      title={isJa ? '設定' : 'Settings'}
                      className={`h-8 px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-semibold transition cursor-pointer ${cardTileBg}`}
                    >
                      <Icon name="Settings" size={14} fluent={false} />
                      <span>{isJa ? '設定' : 'Settings'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        lockSystem();
                      }}
                      title={isJa ? 'ロック' : 'Lock'}
                      className={`w-8 h-8 rounded-xl flex items-center justify-center transition cursor-pointer ${cardTileBg}`}
                    >
                      <Icon name="Lock" size={14} fluent={false} />
                    </button>
                  </div>
                </div>
              </div>

              {/* ================= RIGHT COLUMN: SIDE-BY-SIDE AI CHAT (ALWAYS VISIBLE) ================= */}
              <div
                className={`flex-[0.95] min-w-0 flex flex-col p-4 gap-3 border-t sm:border-t-0 sm:border-l ${subtleDivider} ${
                  isLight ? 'bg-slate-200/35' : 'bg-slate-950/32'
                }`}
              >
                {/* AI Chat Header */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                        isLight ? 'bg-white/75 text-sky-600' : 'bg-slate-800/80 text-sky-300'
                      }`}
                    >
                      <Icon name="Sparkles" size={14} fluent={false} />
                    </div>
                    <div className="min-w-0 leading-tight">
                      <div className="text-xs font-bold truncate">
                        {isJa ? 'AI チャット' : 'AI Chat'}
                      </div>
                      <div className={`text-[10px] truncate ${subTextMuted}`}>
                        {isJa ? '質問・OS操作を直接実行' : 'Ask & control OS'}
                      </div>
                    </div>
                  </div>
                  {messages.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setMessages([])}
                      className={`px-2 py-1 rounded-lg text-[10px] font-semibold transition cursor-pointer ${cardTileBg}`}
                    >
                      {isJa ? '消去' : 'Clear'}
                    </button>
                  )}
                </div>

                {/* Chat Messages Feed */}
                <div className="flex-1 min-h-[210px] max-h-[400px] overflow-y-auto custom-scrollbar space-y-2 pr-1">
                  {messages.length === 0 ? (
                    <div className="h-full flex flex-col justify-center items-center text-center gap-3 py-4 px-2">
                      <div
                        className={`rounded-2xl px-3.5 py-2.5 text-xs font-medium leading-relaxed ${
                          isLight ? 'bg-white/70 text-slate-800' : 'bg-slate-900/60 text-slate-100'
                        }`}
                      >
                        {isJa
                          ? '調べものや OS の操作を話しかけるだけで実行できます。'
                          : 'Ask a question or type an OS command right here.'}
                      </div>
                      <div className="flex flex-wrap justify-center gap-1.5">
                        {(isJa
                          ? ['設定を開いて', 'ブラウザを開いて', 'ライトモードにして', '音量を50にして']
                          : ['Open Settings', 'Open Browser', 'Light mode', 'Volume 50']
                        ).map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => void sendToAIChat(preset)}
                            className="liquid-glass-menu-btn px-2.5 py-1.5 text-[11px]"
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
                          className={`max-w-[88%] rounded-2xl px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                            m.role === 'user'
                              ? isLight
                                ? 'bg-slate-800 text-white font-medium'
                                : 'bg-sky-500/30 border border-sky-300/30 text-white font-medium'
                              : isLight
                              ? 'bg-white/82 border border-slate-900/10 text-slate-900'
                              : 'bg-slate-900/72 border border-white/12 text-slate-100'
                          }`}
                        >
                          {m.text}
                        </div>
                      </div>
                    ))
                  )}

                  {chatLoading && (
                    <div className="flex justify-start">
                      <div
                        className={`rounded-2xl px-3 py-2 text-xs ${
                          isLight ? 'bg-white/75 text-slate-700' : 'bg-slate-900/70 text-slate-200'
                        }`}
                      >
                        {isJa ? '考え中...' : 'Thinking...'}
                      </div>
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                {/* Chat Input */}
                <div className="flex items-center gap-1.5 pt-1">
                  <input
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
                    className={`flex-1 h-9 px-3 rounded-xl border text-xs font-medium outline-none min-w-0 focus:border-sky-400/70 ${inputBg}`}
                  />
                  <button
                    type="button"
                    disabled={chatLoading || !chatInput.trim()}
                    onClick={() => void sendToAIChat(chatInput)}
                    className="h-9 px-3.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-semibold text-xs disabled:opacity-50 whitespace-nowrap transition cursor-pointer shadow-sm"
                  >
                    {isJa ? '送信' : 'Send'}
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
