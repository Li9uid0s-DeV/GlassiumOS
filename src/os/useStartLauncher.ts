import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useOS } from './OSContext';
import { TASKBAR_APPS, AppId, getLocalizedAppTitle } from './types';
import { requestAIChat } from './aiClient';

export interface StartAppEntry {
  uid: string;
  appId: AppId;
  customId?: string;
  label: string;
  icon: string;
  category: 'productivity' | 'media' | 'system' | 'games' | 'custom';
  isCustom?: boolean;
}

export interface StartFileCandidate {
  name: string;
  path: string[];
  type: string;
  content?: string;
}

export interface StartChatMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

export type LauncherActionItem =
  | { kind: 'app'; key: string; app: StartAppEntry }
  | { kind: 'file'; key: string; file: StartFileCandidate }
  | { kind: 'web'; key: string; query: string; url: string; isDirectUrl: boolean }
  | { kind: 'ai'; key: string; query: string };

const RECENT_APPS_STORAGE_KEY = 'glassium_recent_apps_v1';

const CORE_PINNED: {
  appId: AppId;
  fallback: string;
  icon: string;
  category: StartAppEntry['category'];
}[] = [
  { appId: 'browser', fallback: 'Browser', icon: 'browser', category: 'productivity' },
  { appId: 'explorer', fallback: 'Files', icon: 'explorer', category: 'system' },
  { appId: 'notepad', fallback: 'Editor', icon: 'notepad', category: 'productivity' },
  { appId: 'terminal', fallback: 'Terminal', icon: 'terminal', category: 'system' },
  { appId: 'synth', fallback: 'Music', icon: 'synth', category: 'media' },
  { appId: 'entertainment', fallback: 'Entertainment', icon: 'entertainment', category: 'media' },
  { appId: 'game', fallback: 'Games', icon: 'game', category: 'games' },
  { appId: 'glassblox', fallback: 'Glassblox', icon: 'glassblox', category: 'games' },
  { appId: 'calendar', fallback: 'Calendar', icon: 'calendar', category: 'productivity' },
  { appId: 'weather', fallback: 'Weather', icon: 'weather', category: 'productivity' },
  { appId: 'calculator', fallback: 'Calculator', icon: 'calculator', category: 'productivity' },
  { appId: 'settings', fallback: 'Settings', icon: 'settings', category: 'system' },
];

const EXTRA_BUILTINS: {
  appId: AppId;
  fallback: string;
  icon: string;
  category: StartAppEntry['category'];
}[] = [
  { appId: 'ai', fallback: 'AI Assistant', icon: 'ai', category: 'productivity' },
  { appId: 'clock', fallback: 'Clock', icon: 'clock', category: 'productivity' },
  { appId: 'studio', fallback: 'Glassium Studio', icon: 'studio', category: 'media' },
  { appId: 'paint', fallback: 'Spect Studio', icon: 'paint', category: 'media' },
  { appId: 'appstore', fallback: 'App Store', icon: 'appstore', category: 'system' },
  { appId: 'taskmanager', fallback: 'Task Manager', icon: 'taskmanager', category: 'system' },
  { appId: 'chat', fallback: 'Glassium Chat', icon: 'chat', category: 'productivity' },
  { appId: 'retrocade', fallback: 'RetroCade', icon: 'game', category: 'games' },
];

function loadRecentAppIds(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_APPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string').slice(0, 12);
  } catch {
    return [];
  }
}

function saveRecentAppIds(ids: string[]): void {
  try {
    localStorage.setItem(RECENT_APPS_STORAGE_KEY, JSON.stringify(ids.slice(0, 12)));
  } catch {
    // ignore storage quota errors
  }
}

function flattenFileNodes(node: unknown, path: string[] = []): StartFileCandidate[] {
  const results: StartFileCandidate[] = [];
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

export function buildBrowserDestination(raw: string): { url: string; isDirectUrl: boolean } {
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

export function useStartLauncher(open: boolean, onClose: () => void) {
  const {
    openApp,
    installedApps,
    launchInstalledApp,
    fileSystem,
    windows,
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
    shellLayout,
    calendarTasks,
  } = useOS();

  const isLight = theme === 'light';
  const isJa = language === 'ja';

  const [query, setQuery] = useState('');
  const [showAllApps, setShowAllApps] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [recentIds, setRecentIds] = useState<string[]>(() => loadRecentAppIds());

  // Integrated side-by-side AI chat state (used in modes with room for it, e.g. windows default)
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [messages, setMessages] = useState<StartChatMsg[]>([]);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setShowAllApps(false);
      setSelectedIndex(0);
      return;
    }
    setSelectedIndex(0);
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [open, shellMode]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, showAllApps, shellMode]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, chatLoading]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const pinnedApps = useMemo<StartAppEntry[]>(
    () =>
      CORE_PINNED.map((item) => ({
        uid: `pin-${item.appId}`,
        appId: item.appId,
        label: getLocalizedAppTitle(item.appId, language, item.fallback),
        icon: item.icon,
        category: item.category,
      })),
    [language]
  );

  const allApps = useMemo<StartAppEntry[]>(() => {
    const map = new Map<string, StartAppEntry>();
    for (const item of CORE_PINNED) {
      map.set(item.appId, {
        uid: `core-${item.appId}`,
        appId: item.appId,
        label: getLocalizedAppTitle(item.appId, language, item.fallback),
        icon: item.icon,
        category: item.category,
      });
    }
    for (const item of TASKBAR_APPS) {
      if (!map.has(item.appId)) {
        map.set(item.appId, {
          uid: `tb-${item.appId}`,
          appId: item.appId,
          label: getLocalizedAppTitle(item.appId, language, item.label),
          icon: item.appId,
          category: 'productivity',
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
          category: item.category,
        });
      }
    }
    const list: StartAppEntry[] = Array.from(map.values());
    for (const custom of installedApps) {
      const cid = custom.id || custom.appId;
      if (!cid || map.has(cid)) continue;
      list.push({
        uid: `custom-${cid}`,
        appId: custom.appId as AppId,
        customId: cid,
        label: custom.name,
        icon: custom.icon || 'Sparkles',
        category: 'custom',
        isCustom: true,
      });
    }
    return list;
  }, [installedApps, language]);

  const sortedAllApps = useMemo(
    () => [...allApps].sort((a, b) => a.label.localeCompare(b.label, language === 'ja' ? 'ja' : 'en')),
    [allApps, language]
  );

  const recentApps = useMemo<StartAppEntry[]>(() => {
    const byId = new Map<string, StartAppEntry>();
    for (const app of allApps) {
      byId.set(app.customId || app.appId, app);
    }
    const orderedIds = [
      ...recentIds,
      ...windows
        .filter((w) => !w.closed)
        .sort((a, b) => b.zIndex - a.zIndex)
        .map((w) => w.appId),
      'browser',
      'explorer',
      'notepad',
      'synth',
      'settings',
      'ai',
    ];
    const seen = new Set<string>();
    const result: StartAppEntry[] = [];
    for (const id of orderedIds) {
      if (seen.has(id)) continue;
      const found = byId.get(id);
      if (found) {
        seen.add(id);
        result.push(found);
      }
      if (result.length >= 6) break;
    }
    return result;
  }, [allApps, recentIds, windows]);

  const allFiles = useMemo<StartFileCandidate[]>(() => flattenFileNodes(fileSystem), [fileSystem]);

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
      .slice(0, 8);
  }, [allApps, lowerQuery]);

  const matchedFiles = useMemo(() => {
    if (!lowerQuery) return allFiles.slice(0, 5);
    return allFiles
      .filter(
        (f) =>
          f.name.toLowerCase().includes(lowerQuery) ||
          f.path.join('/').toLowerCase().includes(lowerQuery)
      )
      .slice(0, 6);
  }, [allFiles, lowerQuery]);

  const browserDest = useMemo(
    () => (trimmedQuery ? buildBrowserDestination(trimmedQuery) : null),
    [trimmedQuery]
  );

  const recordRecent = useCallback((id: string) => {
    setRecentIds((prev) => {
      const next = [id, ...prev.filter((item) => item !== id)].slice(0, 12);
      saveRecentAppIds(next);
      return next;
    });
  }, []);

  const launchAppEntry = useCallback(
    (entry: StartAppEntry) => {
      recordRecent(entry.customId || entry.appId);
      if (entry.isCustom && entry.customId) {
        launchInstalledApp(entry.customId);
      } else {
        openApp(entry.appId);
      }
      onClose();
    },
    [launchInstalledApp, onClose, openApp, recordRecent]
  );

  const openFileCandidate = useCallback(
    (file: StartFileCandidate) => {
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
    },
    [onClose, openApp]
  );

  const launchBrowserSearch = useCallback(
    (raw: string) => {
      const dest = buildBrowserDestination(raw);
      openApp('browser', { payload: { url: dest.url } });
      onClose();
    },
    [onClose, openApp]
  );

  const executeOSAction = useCallback(
    (act: { type?: string; target?: unknown; value?: unknown } | undefined) => {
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
    },
    [
      closeAllWindows,
      lockSystem,
      openApp,
      setAuroraColor,
      setShellMode,
      setTheme,
      setVolume,
      setWallpaper,
      snapAllWindows5050,
    ]
  );

  const sendToAIChat = useCallback(
    async (promptText: string) => {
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
    },
    [chatLoading, executeOSAction, isJa, messages]
  );

  const openAIWithQuery = useCallback(
    (promptText: string) => {
      const clean = promptText.trim();
      if (!clean) {
        openApp('ai');
      } else {
        openApp('ai', { payload: { initialPrompt: clean } });
      }
      onClose();
    },
    [onClose, openApp]
  );

  /** Flat list of keyboard-navigable search results when query is non-empty */
  const searchActionItems = useMemo<LauncherActionItem[]>(() => {
    if (!trimmedQuery) return [];
    const items: LauncherActionItem[] = [];
    for (const app of matchedApps) {
      items.push({ kind: 'app', key: `app-${app.uid}`, app });
    }
    for (const file of matchedFiles) {
      items.push({ kind: 'file', key: `file-${file.path.join('/')}`, file });
    }
    if (browserDest) {
      items.push({
        kind: 'web',
        key: 'web-search',
        query: trimmedQuery,
        url: browserDest.url,
        isDirectUrl: browserDest.isDirectUrl,
      });
    }
    items.push({ kind: 'ai', key: 'ai-ask', query: trimmedQuery });
    return items;
  }, [browserDest, matchedApps, matchedFiles, trimmedQuery]);

  const executeActionItem = useCallback(
    (item: LauncherActionItem, useInlineChat: boolean) => {
      if (item.kind === 'app') {
        launchAppEntry(item.app);
      } else if (item.kind === 'file') {
        openFileCandidate(item.file);
      } else if (item.kind === 'web') {
        launchBrowserSearch(item.query);
      } else if (item.kind === 'ai') {
        if (useInlineChat) {
          setQuery('');
          void sendToAIChat(item.query);
        } else {
          openAIWithQuery(item.query);
        }
      }
    },
    [launchAppEntry, launchBrowserSearch, openAIWithQuery, openFileCandidate, sendToAIChat]
  );

  /**
   * Shared keyboard navigation handler for ArrowUp/Down/Left/Right + Enter across
   * both search results and default app grids.
   */
  const createKeyboardHandler = useCallback(
    (gridItems: StartAppEntry[], gridCols: number, useInlineChat: boolean) =>
      (e: React.KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
          return;
        }
        if (trimmedQuery) {
          const total = searchActionItems.length;
          if (total === 0) return;
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setSelectedIndex((prev) => (prev + 1) % total);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setSelectedIndex((prev) => (prev - 1 + total) % total);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            const chosen = searchActionItems[Math.min(selectedIndex, total - 1)];
            if (chosen) executeActionItem(chosen, useInlineChat);
          }
          return;
        }

        const total = gridItems.length;
        if (total === 0) return;
        const step = Math.max(1, gridCols);
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          setSelectedIndex((prev) => (prev + 1) % total);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setSelectedIndex((prev) => (prev - 1 + total) % total);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          setSelectedIndex((prev) => (prev + step < total ? prev + step : prev % step));
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setSelectedIndex((prev) =>
            prev - step >= 0 ? prev - step : Math.min(total - 1, prev + Math.floor((total - 1 - prev) / step) * step)
          );
        } else if (e.key === 'Enter') {
          e.preventDefault();
          const chosen = gridItems[Math.min(selectedIndex, total - 1)];
          if (chosen) launchAppEntry(chosen);
        }
      },
    [executeActionItem, launchAppEntry, onClose, searchActionItems, selectedIndex, trimmedQuery]
  );

  return {
    // OS state
    user,
    theme,
    isLight,
    language,
    isJa,
    shellMode,
    uiStyle,
    shellLayout,
    calendarTasks,
    lockSystem,
    openApp,
    setShellMode,
    // Search & lists
    query,
    setQuery,
    trimmedQuery,
    showAllApps,
    setShowAllApps,
    selectedIndex,
    setSelectedIndex,
    pinnedApps,
    allApps,
    sortedAllApps,
    recentApps,
    matchedApps,
    matchedFiles,
    browserDest,
    searchActionItems,
    // Actions
    launchAppEntry,
    openFileCandidate,
    launchBrowserSearch,
    openAIWithQuery,
    executeActionItem,
    createKeyboardHandler,
    // Side-by-side AI chat
    chatInput,
    setChatInput,
    chatLoading,
    messages,
    setMessages,
    sendToAIChat,
    // Refs
    searchInputRef,
    chatEndRef,
  };
}
