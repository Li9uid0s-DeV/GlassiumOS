import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import {
  ProxyEngine,
  ProxyRelayNodeId,
  PROXY_RELAY_SERVERS,
  getDefaultWispUrl,
  getDefaultBareUrl,
  encodeUltraviolet,
  encodeScramjet,
  getServiceWorkerProxyUrl,
  ensureServiceWorkerReady,
  ensureProxyRuntimesReady,
  ensureBareMuxTransport,
  configureServiceWorkerWisp,
  testWispServerConnection,
  fetchHtmlViaProxyCascade,
  generateGcsStandaloneLauncherHtml,
} from '../proxyService';
import { useOS } from '../OSContext';
import { Icon } from '../Icon';
import { MaterialSymbolIcon } from '../materialSymbolMap';
import { useWindowMorphDock } from '../WindowMorphDock';
import {
  BackendDiagnosticResult,
  backendFetch,
  diagnoseBackendUrl,
  getBackendBaseUrl,
} from '../backendConfig';

interface Props {
  payload?: { url?: string; isImage?: boolean; engine?: ProxyEngine };
}

const DEFAULT_HOME = 'about:start';

const SPEED_DIAL = [
  { label: 'Monochrome', url: 'https://monochrome.tf', icon: 'music_note', descEn: 'Hi-Fi Music Proxy', descJa: 'Hi-Fi 音楽プロキシ' },
  { label: 'DuckDuckGo', url: 'https://html.duckduckgo.com/html/', icon: 'search', descEn: 'Private Web Search', descJa: 'プライバシー検索' },
  { label: 'YouTube Proxy', url: 'about:youtube', icon: 'smart_display', descEn: 'NoCookie & Piped Player', descJa: 'NoCookie & Piped 再生' },
  { label: 'Roblox Login', url: 'https://www.roblox.com/login', icon: 'sports_esports', descEn: 'Roblox Auth via Proxy', descJa: 'プロキシ経由でログイン' },
  { label: 'GCS Gateway', url: 'about:gcs', icon: 'cloud_queue', descEn: 'Cloud Storage Sandbox', descJa: 'クラウドストレージ中継' },
  { label: 'Wikipedia', url: 'https://ja.wikipedia.org', icon: 'menu_book', descEn: 'Encyclopedia via SW', descJa: 'SW経由で百科事典を閲覧' },
  { label: 'GitHub', url: 'https://github.com', icon: 'code', descEn: 'Zero-404 Repo Hub', descJa: 'リポジトリハブ' },
  { label: 'MDN Docs', url: 'https://developer.mozilla.org', icon: 'description', descEn: 'Web API Reference', descJa: 'Web API リファレンス' },
];

interface GitHubRepoItem {
  id: number;
  full_name: string;
  description: string;
  stargazers_count: number;
  language: string;
  html_url: string;
  homepage?: string;
}

interface WikiSearchResult {
  title: string;
  snippet: string;
  pageid: number;
}

export type BrowserSkinMode = 'chrome' | 'opera-gx' | 'firefox';
export type BrowserLayoutMode = 'floating-top' | 'vertical-dock' | 'minimal';

interface BrowserTabItem {
  id: string;
  url: string;
  title: string;
}

interface BrowserBookmarkItem {
  title: string;
  url: string;
}

const DEFAULT_BOOKMARKS: BrowserBookmarkItem[] = [
  { title: 'Start', url: 'about:start' },
  { title: 'YouTube', url: 'about:youtube' },
  { title: 'Monochrome', url: 'https://monochrome.tf' },
  { title: 'Wikipedia', url: 'https://ja.wikipedia.org' },
  { title: 'GitHub', url: 'https://github.com' },
];

export interface YouTubeProxyVideoItem {
  videoId: string;
  title: string;
  author: string;
  thumbnail: string;
  lengthSeconds: number;
}

const DEFAULT_YOUTUBE_VIDEOS: YouTubeProxyVideoItem[] = [
  {
    videoId: 'jfKfPfyJRdk',
    title: 'lofi hip hop radio - beats to relax/study to',
    author: 'Lofi Girl',
    thumbnail: 'https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg',
    lengthSeconds: 0,
  },
  {
    videoId: 'aqz-KE-bpKQ',
    title: 'Big Buck Bunny 60fps 4K - Blender Open Movie',
    author: 'Blender Foundation',
    thumbnail: 'https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg',
    lengthSeconds: 634,
  },
  {
    videoId: 'LXb3EKWsInQ',
    title: 'COSTA RICA IN 4K 60fps HDR',
    author: 'Jacob + Katie Schwarz',
    thumbnail: 'https://i.ytimg.com/vi/LXb3EKWsInQ/hqdefault.jpg',
    lengthSeconds: 314,
  },
  {
    videoId: 'eRsGyueVLvQ',
    title: 'Sintel - Blender Open Movie',
    author: 'Blender Foundation',
    thumbnail: 'https://i.ytimg.com/vi/eRsGyueVLvQ/hqdefault.jpg',
    lengthSeconds: 888,
  },
];

function extractYouTubeVideoId(urlOrId: string): string | null {
  const s = urlOrId.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s.startsWith('http') ? s : `https://${s}`);
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      if (id && id.length === 11) return id;
    }
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v && v.length === 11) return v;
      const parts = u.pathname.split('/').filter(Boolean);
      const embedIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'v');
      if (embedIdx !== -1 && parts[embedIdx + 1]?.length === 11) {
        return parts[embedIdx + 1];
      }
    }
  } catch {
    // ignore
  }
  return null;
}

function normalizeUrl(input: string): string {
  const v = input.trim();
  if (!v || v === 'about:start' || v === 'about:blank' || v.startsWith('about:')) return v;
  if (/^gcs:\/\//i.test(v)) {
    return 'https://storage.googleapis.com/' + v.replace(/^gcs:\/+/i, '');
  }
  if (/^(jsdelivr|gh):/i.test(v)) {
    const repoPath = v.replace(/^(jsdelivr|gh):\/+/i, '').replace(/^(jsdelivr|gh):/i, '');
    const parts = repoPath.split('/');
    if (parts.length >= 2) {
      return `https://github.com/${parts[0]}/${parts[1].replace(/\.git$/i, '')}`;
    }
  }
  if (/^https?:\/\/(www\.)?google\.[a-z.]+\/search\?/i.test(v)) {
    try {
      const u = new URL(v);
      const q = u.searchParams.get('q');
      if (q) return 'https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q);
    } catch {
      // ignore
    }
  }
  if (/^https?:\/\//i.test(v)) return v;
  if (/^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(v)) return 'https://' + v;
  return 'https://html.duckduckgo.com/html/?q=' + encodeURIComponent(v);
}

export function BrowserApp({ payload }: Props) {
  const { language, theme, isMobileUI } = useOS();
  const isJa = language === 'ja';
  const isLight = theme === 'light';
  const initialUrl = payload?.url ?? DEFAULT_HOME;
  const isImage = payload?.isImage;

  const [address, setAddress] = useState(initialUrl);
  const [loadedUrl, setLoadedUrl] = useState(initialUrl);
  const [inputVal, setInputVal] = useState(initialUrl === 'about:start' ? '' : initialUrl);
  const [engine, setEngine] = useState<ProxyEngine>(payload?.engine ?? 'scramjet');
  const [relayNode, setRelayNode] = useState<ProxyRelayNodeId>('auto');
  const [wispServer, setWispServer] = useState<string>(() => getDefaultWispUrl());
  const [customWispInput, setCustomWispInput] = useState<string>('');
  const [wispModeLabel, setWispModeLabel] = useState<string>('BareMux + Service Worker');
  const [activeNodeLabel, setActiveNodeLabel] = useState<string>(() =>
    isJa ? '隔離プロキシ（サンドボックス）' : 'Isolated Proxy (Sandbox)'
  );
  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false);

  const [history, setHistory] = useState<string[]>([initialUrl]);
  const [historyIdx, setHistoryIdx] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [latency, setLatency] = useState(12);
  const [frameError, setFrameError] = useState(false);
  const [proxyDiagnostic, setProxyDiagnostic] = useState<BackendDiagnosticResult | null>(null);
  const [isDiagnosing, setIsDiagnosing] = useState(false);

  const [forceRawIframe, setForceRawIframe] = useState(true);
  const [swIframeSrc, setSwIframeSrc] = useState<string>('');
  const [proxiedSrcDoc, setProxiedSrcDoc] = useState<string>('');
  // Security: Service Worker interception requires same-origin iframe (allow-same-origin),
  // which exposes parent localStorage. Consent is strictly per-hostname (never sticky across sites)
  // and auto-resets whenever navigating to another host or internal about: view.
  const [confirmedSwHost, setConfirmedSwHost] = useState<string | null>(null);
  const [pendingSwConfirmUrl, setPendingSwConfirmUrl] = useState<string>('');
  const [pendingSwConfirmNode, setPendingSwConfirmNode] = useState<ProxyRelayNodeId>('wisp-mux');
  const loadGenRef = useRef<number>(0);
  const activeRenderGenRef = useRef<number>(0);
  const loadAbortRef = useRef<AbortController | null>(null);

  const extractHostname = useCallback((rawUrl: string): string | null => {
    try {
      const parsed = new URL(rawUrl.trim());
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      return parsed.hostname.toLowerCase();
    } catch {
      return null;
    }
  }, []);

  const isValidSwProxyRoute = useCallback((src: string): boolean => {
    return src.startsWith('/scramjet/') || src.startsWith('/uv/service/');
  }, []);

  useEffect(() => {
    return () => {
      loadAbortRef.current?.abort();
    };
  }, []);

  // storage.googleapis.com Gateway state
  const [gcsBucketInput, setGcsBucketInput] = useState('https://storage.googleapis.com/tfjs-models/');
  const [gcsCustomTargetUrl, setGcsCustomTargetUrl] = useState('https://monochrome.st');
  const [gcsBlobSandboxUrl, setGcsBlobSandboxUrl] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (gcsBlobSandboxUrl) URL.revokeObjectURL(gcsBlobSandboxUrl);
    };
  }, [gcsBlobSandboxUrl]);

  // Built-in GitHub Explorer state
  const [ghQuery, setGhQuery] = useState('three.js webgl');
  const [ghRepos, setGhRepos] = useState<GitHubRepoItem[]>([]);
  const [ghLoading, setGhLoading] = useState(false);
  const [selectedRepoReadme, setSelectedRepoReadme] = useState<{ name: string; content: string; url: string } | null>(null);

  // Built-in Search & Wikipedia Reader state
  const [wikiResults, setWikiResults] = useState<WikiSearchResult[]>([]);
  const [wikiArticle, setWikiArticle] = useState<{ title: string; extract: string; url: string } | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);

  // Minimal Browser Skin ('chrome' | 'opera-gx' | 'firefox')
  const [browserSkin, setBrowserSkin] = useState<BrowserSkinMode>(() => {
    try {
      const saved = localStorage.getItem('glasis_browser_skin') as BrowserSkinMode | null;
      if (saved === 'opera-gx' || saved === 'chrome' || saved === 'firefox') return saved;
    } catch {
      // ignore
    }
    return 'chrome';
  });

  useEffect(() => {
    try {
      localStorage.setItem('glasis_browser_skin', browserSkin);
    } catch {
      // ignore
    }
  }, [browserSkin]);

  // GlassiumOS 6.0 Unified Floating Glass Layout Mode ('floating-top' | 'vertical-dock' | 'minimal')
  const [browserLayoutMode, setBrowserLayoutMode] = useState<BrowserLayoutMode>(() => {
    try {
      const saved = localStorage.getItem('glassium_os6_browser_layout') as BrowserLayoutMode | null;
      if (saved === 'floating-top' || saved === 'vertical-dock' || saved === 'minimal') return saved;
    } catch {
      // ignore
    }
    return 'floating-top';
  });

  useEffect(() => {
    try {
      localStorage.setItem('glassium_os6_browser_layout', browserLayoutMode);
    } catch {
      // ignore
    }
  }, [browserLayoutMode]);

  // Dynamic Multi-Tab State
  const [tabs, setTabs] = useState<BrowserTabItem[]>(() => [
    {
      id: 'tab-initial',
      url: initialUrl,
      title: initialUrl === 'about:start' ? 'New Tab' : initialUrl,
    },
  ]);
  const [activeTabId, setActiveTabId] = useState<string>('tab-initial');

  // Bookmarks Bar State
  const [bookmarks, setBookmarks] = useState<BrowserBookmarkItem[]>(() => {
    try {
      const raw = localStorage.getItem('glassium_os6_browser_bookmarks');
      if (raw) {
        const parsed = JSON.parse(raw) as BrowserBookmarkItem[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_BOOKMARKS;
  });
  const [showBookmarksBar, setShowBookmarksBar] = useState<boolean>(false);
  const [omniboxFocused, setOmniboxFocused] = useState<boolean>(false);

  useEffect(() => {
    try {
      localStorage.setItem('glassium_os6_browser_bookmarks', JSON.stringify(bookmarks));
    } catch {
      // ignore
    }
  }, [bookmarks]);

  useEffect(() => {
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTabId
          ? {
              ...t,
              url: loadedUrl,
              title:
                loadedUrl === 'about:start'
                  ? isJa
                    ? '新しいタブ'
                    : 'New Tab'
                  : loadedUrl === 'about:youtube'
                  ? 'YouTube Proxy'
                  : loadedUrl.replace(/^https?:\/\/(www\.)?/, '').slice(0, 26),
            }
          : t
      )
    );
  }, [activeTabId, isJa, loadedUrl]);

  const isCurrentBookmarked = useMemo(
    () => bookmarks.some((b) => b.url === loadedUrl),
    [bookmarks, loadedUrl]
  );

  const toggleCurrentBookmark = () => {
    if (isCurrentBookmarked) {
      setBookmarks((prev) => prev.filter((b) => b.url !== loadedUrl));
    } else {
      const label =
        loadedUrl === 'about:start'
          ? isJa
            ? 'スタート'
            : 'Start'
          : loadedUrl.replace(/^https?:\/\/(www\.)?/, '').split('/')[0] || loadedUrl;
      setBookmarks((prev) => [...prev, { title: label.slice(0, 20), url: loadedUrl }]);
      setShowBookmarksBar(true);
    }
  };

  // YouTube Proxy state
  const [ytQuery, setYtQuery] = useState<string>('lofi hip hop');
  const [ytVideos, setYtVideos] = useState<YouTubeProxyVideoItem[]>(DEFAULT_YOUTUBE_VIDEOS);
  const [activeYtVideo, setActiveYtVideo] = useState<YouTubeProxyVideoItem>(DEFAULT_YOUTUBE_VIDEOS[0]);
  const [ytLoading, setYtLoading] = useState<boolean>(false);
  const [ytEmbedServer, setYtEmbedServer] = useState<'nocookie' | 'invidious' | 'piped'>('nocookie');

  const [logs, setLogs] = useState<{ time: string; text: string }[]>([]);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const addLog = useCallback((text: string) => {
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setLogs((prev) => [...prev.slice(-19), { time, text }]);
  }, []);

  const runBackendDiagnostics = useCallback(
    async (expectedGen?: number) => {
      const gen = expectedGen ?? loadGenRef.current;
      setIsDiagnosing(true);
      try {
        const report = await diagnoseBackendUrl(getBackendBaseUrl());
        if (gen !== loadGenRef.current) return null;
        setProxyDiagnostic(report);
        if (report.latencyMs) setLatency(report.latencyMs);
        addLog(
          `[Diagnostic] ${isJa ? report.titleJa : report.titleEn}: ${isJa ? report.detailJa : report.detailEn}`
        );
        return report;
      } finally {
        if (gen === loadGenRef.current) {
          setIsDiagnosing(false);
        }
      }
    },
    [addLog, isJa]
  );

  useEffect(() => {
    const onBackendChanged = () => {
      const nextWisp = getDefaultWispUrl();
      setWispServer((prev) => (prev.includes('/wisp/') ? nextWisp : prev));
    };
    window.addEventListener('glassium-backend-url-changed', onBackendChanged);
    return () => window.removeEventListener('glassium-backend-url-changed', onBackendChanged);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const bareUrl = getDefaultBareUrl();
        const [ready, muxStatus] = await Promise.all([
          ensureServiceWorkerReady(),
          ensureBareMuxTransport(wispServer, bareUrl),
        ]);
        if (cancelled) return;
        configureServiceWorkerWisp(wispServer, engine, relayNode, bareUrl);
        setLatency(muxStatus.latencyMs);
        const transportDesc =
          muxStatus.transport === 'epoxy-wisp'
            ? `Epoxy Wisp -> ${muxStatus.endpoint}`
            : muxStatus.transport === 'bare-fallback'
            ? `Bare Fallback -> ${muxStatus.endpoint}`
            : `SW Bare Tunnel -> ${muxStatus.endpoint}`;
        setWispModeLabel(transportDesc);
        if (ready) addLog(`[SW] ${engine.toUpperCase()} ready (${transportDesc})`);
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Service Worker / Transport init error';
          setWispModeLabel(`Fallback Relay (${msg})`);
          addLog(`[Warn] Proxy transport fallback: ${msg}`);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [wispServer, engine, relayNode, addLog]);

  const handleSelectWispServer = useCallback(
    async (nextWispUrl: string) => {
      const clean = nextWispUrl.trim();
      if (!clean) return;
      const bareUrl = getDefaultBareUrl();
      setWispServer(clean);
      try {
        configureServiceWorkerWisp(clean, engine, relayNode, bareUrl);
        const [res, mux] = await Promise.all([
          testWispServerConnection(clean),
          ensureBareMuxTransport(clean, bareUrl, true),
        ]);
        setLatency(mux.latencyMs || res.latencyMs);
        setWispModeLabel(
          mux.transport === 'epoxy-wisp'
            ? `Epoxy Wisp (${clean})`
            : mux.transport === 'bare-fallback'
            ? `Bare Fallback (${bareUrl})`
            : res.mode
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Connection test error';
        setWispModeLabel(`Standby (${msg})`);
        addLog(`[Warn] Wisp switch error: ${msg}`);
      }
    },
    [addLog, engine, relayNode]
  );

  const searchGitHubRepos = useCallback(async (q: string, expectedGen?: number) => {
    const gen = expectedGen ?? ++loadGenRef.current;
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;
    const isStale = () => gen !== loadGenRef.current || controller.signal.aborted;

    setGhLoading(true);
    setSelectedRepoReadme(null);
    try {
      const res = await fetch(
        `https://api.github.com/search/repositories?q=${encodeURIComponent(q || 'webgl')}&sort=stars&per_page=8`,
        { signal: controller.signal }
      );
      if (isStale()) return;
      if (res.ok) {
        const data = await res.json();
        if (isStale()) return;
        setGhRepos(data.items || []);
      }
    } catch {
      if (isStale()) return;
      setGhRepos([
        {
          id: 1,
          full_name: 'mrdoob/three.js',
          description: 'JavaScript 3D Library for WebGL and WebGPU.',
          stargazers_count: 102400,
          language: 'JavaScript',
          html_url: 'https://github.com/mrdoob/three.js',
        },
        {
          id: 2,
          full_name: 'facebook/react',
          description: 'The library for web and native user interfaces.',
          stargazers_count: 228000,
          language: 'TypeScript',
          html_url: 'https://github.com/facebook/react',
        },
      ]);
    } finally {
      if (!isStale()) {
        setGhLoading(false);
      }
    }
  }, []);

  const openGitHubRepoDetail = useCallback(async (fullName: string, expectedGen?: number) => {
    const gen = expectedGen ?? ++loadGenRef.current;
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;
    const isStale = () => gen !== loadGenRef.current || controller.signal.aborted;

    setGhLoading(true);
    try {
      const res = await fetch(`https://api.github.com/repos/${fullName}/readme`, {
        headers: { Accept: 'application/vnd.github.v3.raw' },
        signal: controller.signal,
      });
      if (isStale()) return;
      if (res.ok) {
        const text = await res.text();
        if (isStale()) return;
        setSelectedRepoReadme({
          name: fullName,
          content: text.slice(0, 4000),
          url: `https://github.com/${fullName}`,
        });
      } else {
        setSelectedRepoReadme({
          name: fullName,
          content: `# ${fullName}\n\nRepository verified via GitHub REST API.`,
          url: `https://github.com/${fullName}`,
        });
      }
    } catch {
      if (isStale()) return;
      setSelectedRepoReadme({
        name: fullName,
        content: `# ${fullName}\n\nRepository loaded in Safe Reader.`,
        url: `https://github.com/${fullName}`,
      });
    } finally {
      if (!isStale()) {
        setGhLoading(false);
      }
    }
  }, []);

  const runSmartSearch = useCallback(async (q: string, expectedGen?: number) => {
    const cleanQ = q.trim() || 'GlassiumOS';
    const gen = expectedGen ?? ++loadGenRef.current;
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;
    const isStale = () => gen !== loadGenRef.current || controller.signal.aborted;

    setSearchLoading(true);
    setWikiArticle(null);
    const hasJaChars = /[\u3040-\u30ff\u4e00-\u9faf]/.test(cleanQ);
    const lang = hasJaChars ? 'ja' : 'en';
    try {
      const url = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(cleanQ)}&utf8=&format=json&origin=*&srlimit=6`;
      const res = await fetch(url, { signal: controller.signal });
      if (isStale()) return;
      if (res.ok) {
        const data = await res.json();
        if (isStale()) return;
        const items: WikiSearchResult[] = (data?.query?.search || []).map((it: { title: string; snippet: string; pageid: number }) => ({
          title: it.title,
          snippet: it.snippet.replace(/<\/?[^>]+(>|$)/g, ''),
          pageid: it.pageid,
        }));
        setWikiResults(items);
        if (items.length > 0) {
          const sumRes = await fetch(
            `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(items[0].title)}`,
            { signal: controller.signal }
          );
          if (isStale()) return;
          if (sumRes.ok) {
            const sumData = await sumRes.json();
            if (isStale()) return;
            if (sumData.extract) {
              setWikiArticle({
                title: sumData.title || items[0].title,
                extract: sumData.extract,
                url: sumData.content_urls?.desktop?.page || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(items[0].title)}`,
              });
            }
          }
        }
      }
    } catch {
      if (isStale()) return;
      setWikiResults([]);
    } finally {
      if (!isStale()) {
        setSearchLoading(false);
      }
    }
  }, []);

  const loadProxiedWebpage = useCallback(
    async (
      targetUrl: string,
      nodeToUse: ProxyRelayNodeId = relayNode,
      engineToUse: ProxyEngine = engine,
      opts?: { expectedGen?: number; confirmedHostOverride?: string | null }
    ) => {
      if (!targetUrl || targetUrl === 'about:start' || targetUrl.startsWith('about:')) return;
      const gen = opts?.expectedGen ?? ++loadGenRef.current;
      loadAbortRef.current?.abort();
      const controller = new AbortController();
      loadAbortRef.current = controller;
      const isStale = () => gen !== loadGenRef.current || controller.signal.aborted;

      const targetHost = extractHostname(targetUrl);
      const effectiveConfirmedHost =
        opts?.confirmedHostOverride !== undefined ? opts.confirmedHostOverride : confirmedSwHost;
      const isSwHostConfirmed = Boolean(targetHost && effectiveConfirmedHost === targetHost);

      setIsLoading(true);
      setFrameError(false);
      setProxyDiagnostic(null);
      setPendingSwConfirmUrl('');
      const t0 = performance.now();

      const explicitSwRequested = nodeToUse === 'wisp-mux' || nodeToUse === 'sw-tunnel';

      if (explicitSwRequested && !isSwHostConfirmed) {
        setSwIframeSrc('');
        setProxiedSrcDoc('');
        setPendingSwConfirmUrl(targetUrl);
        setPendingSwConfirmNode(nodeToUse);
        setActiveNodeLabel(
          isJa ? 'SWプロキシ（同一オリジン確認待ち）' : 'SW Proxy (Awaiting Same-Origin Confirmation)'
        );
        setIsLoading(false);
        addLog(`[Security Gate] SW proxy paused pending per-host same-origin confirmation for ${targetUrl}`);
        return;
      }

      if (explicitSwRequested && isSwHostConfirmed) {
        let swReady = false;
        let muxStatus: {
          transport: 'epoxy-wisp' | 'bare-fallback' | 'sw-fallback';
          endpoint: string;
          latencyMs: number;
        } = { transport: 'sw-fallback', endpoint: getDefaultBareUrl(), latencyMs: 12 };
        const bareUrl = getDefaultBareUrl();

        try {
          await ensureProxyRuntimesReady();
          if (isStale()) return;
          configureServiceWorkerWisp(wispServer, engineToUse, nodeToUse, bareUrl);
          const [readyRes, muxRes] = await Promise.all([
            ensureServiceWorkerReady(),
            ensureBareMuxTransport(wispServer, bareUrl),
          ]);
          if (isStale()) return;
          swReady = readyRes;
          muxStatus = {
            transport: muxRes.transport,
            endpoint: muxRes.endpoint,
            latencyMs: muxRes.latencyMs,
          };
        } catch (err) {
          if (isStale()) return;
          const msg = err instanceof Error ? err.message : 'Proxy initialization failed';
          addLog(`[Warn] SW init fallback -> Isolated HTTP cascade (${msg})`);
        }

        if (isStale()) return;

        if (swReady) {
          try {
            const swRoute = getServiceWorkerProxyUrl(targetUrl, engineToUse);
            if (isStale()) return;
            activeRenderGenRef.current = gen;
            setProxiedSrcDoc('');
            setSwIframeSrc(swRoute);
            const transportTag =
              muxStatus.transport === 'epoxy-wisp'
                ? `Epoxy Wisp (${muxStatus.endpoint})`
                : muxStatus.transport === 'bare-fallback'
                ? `Bare Fallback (${muxStatus.endpoint})`
                : `SW Bare Tunnel (${muxStatus.endpoint})`;
            setActiveNodeLabel(`${engineToUse.toUpperCase()} · ${transportTag}`);
            setLatency(Math.max(5, Math.round(performance.now() - t0)));
            addLog(`[SW Route - Per-Host Same-Origin Opt-In] ${engineToUse} -> ${swRoute}`);
            window.setTimeout(() => {
              if (gen === loadGenRef.current) setIsLoading(false);
            }, 450);
            return;
          } catch (err) {
            if (isStale()) return;
            const msg = err instanceof Error ? err.message : 'SW route generation error';
            addLog(`[Warn] SW route error, falling back to Isolated HTTP cascade: ${msg}`);
          }
        }
      }

      addLog(`[Isolated Proxy Cascade] Fetching ${targetUrl} via ${nodeToUse}`);
      try {
        const result = await fetchHtmlViaProxyCascade(targetUrl, nodeToUse, controller.signal);
        if (isStale()) return;
        activeRenderGenRef.current = gen;
        setSwIframeSrc('');
        setProxiedSrcDoc(result.html);
        setActiveNodeLabel(`${result.usedNode} · ${isJa ? '隔離サンドボックス' : 'Isolated Sandbox'}`);
        setLatency(Math.max(8, Math.round(performance.now() - t0)));
        addLog(`[200 OK · Isolated] Rendered ${result.finalUrl} via ${result.usedNode}`);
      } catch (err) {
        if (isStale()) return;
        const msg = err instanceof Error ? err.message : 'Proxy relay error';
        addLog(`[Error] ${msg}`);
        setFrameError(true);
        void runBackendDiagnostics(gen);
      } finally {
        if (!isStale()) {
          setIsLoading(false);
        }
      }
    },
    [addLog, confirmedSwHost, engine, extractHostname, isJa, relayNode, runBackendDiagnostics, wispServer]
  );

  // Search YouTube via full backend URL (never relative /api/youtube/search on custom domain)
  const searchYouTubeProxy = useCallback(async (query: string, expectedGen?: number) => {
    const clean = query.trim();
    if (!clean) return;
    const gen = expectedGen ?? ++loadGenRef.current;
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;
    const isStale = () => gen !== loadGenRef.current || controller.signal.aborted;

    setYtLoading(true);
    try {
      const directId = extractYouTubeVideoId(clean);
      if (directId) {
        const customVid: YouTubeProxyVideoItem = {
          videoId: directId,
          title: `YouTube Video (${directId})`,
          author: 'YouTube Direct Proxy',
          thumbnail: `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`,
          lengthSeconds: 240,
        };
        if (isStale()) return;
        setActiveYtVideo(customVid);
        setYtVideos((prev) => [customVid, ...prev.filter((v) => v.videoId !== directId)]);
        setYtLoading(false);
        return;
      }

      const res = await backendFetch(`/api/youtube/search?q=${encodeURIComponent(clean)}`, {
        signal: controller.signal,
      });
      if (isStale()) return;
      if (res.ok) {
        const data = await res.json();
        if (isStale()) return;
        if (Array.isArray(data.items) && data.items.length > 0) {
          setYtVideos(data.items);
          setActiveYtVideo(data.items[0]);
          return;
        }
      }
    } catch {
      // fallback to existing videos
    } finally {
      if (!isStale()) {
        setYtLoading(false);
      }
    }
  }, []);

  const navigateTo = useCallback(
    (
      url: string,
      overrideForceRaw = true,
      options?: { pushHistory?: boolean; nodeOverride?: ProxyRelayNodeId; engineOverride?: ProxyEngine }
    ) => {
      const norm = normalizeUrl(url);
      // Invalidate any in-flight proxied page load or view fetch before switching views
      const gen = ++loadGenRef.current;
      loadAbortRef.current?.abort();
      loadAbortRef.current = null;

      const effectiveNode = options?.nodeOverride ?? relayNode;
      const effectiveEngine = options?.engineOverride ?? engine;
      if (options?.nodeOverride && options.nodeOverride !== relayNode) {
        setRelayNode(options.nodeOverride);
      }
      if (options?.engineOverride && options.engineOverride !== engine) {
        setEngine(options.engineOverride);
      }

      // Security: revoke same-origin SW consent whenever leaving the confirmed host
      const nextHost = extractHostname(norm);
      if (!nextHost || (confirmedSwHost && confirmedSwHost !== nextHost)) {
        setConfirmedSwHost(null);
      }

      const isYtUrl = /(?:youtube\.com|youtu\.be)/i.test(norm) || norm === 'about:youtube';
      const willUseSmartSearch = norm.startsWith('about:search?q=');
      const effectiveForceRaw = willUseSmartSearch ? false : overrideForceRaw;
      const willUseGitHubHub = !effectiveForceRaw && (norm.includes('github.com') || norm.includes('github.io'));
      const willLoadProxiedWebpage =
        !isYtUrl &&
        !willUseGitHubHub &&
        !willUseSmartSearch &&
        norm !== 'about:start' &&
        norm !== 'about:gcs' &&
        !norm.startsWith('about:');

      setIsLoading(willLoadProxiedWebpage);
      setFrameError(false);
      setProxyDiagnostic(null);
      setPendingSwConfirmUrl('');
      setForceRawIframe(effectiveForceRaw);
      setAddress(norm);
      setInputVal(
        norm === 'about:start' || norm === 'about:gcs' || norm === 'about:youtube'
          ? ''
          : norm.replace(/^about:search\?q=/, '')
      );
      setLoadedUrl(norm);

      if (!willLoadProxiedWebpage) {
        // Clear any buffered proxied content so a previous web page can never overlay internal views
        activeRenderGenRef.current = gen;
        setProxiedSrcDoc('');
        setSwIframeSrc('');
      }

      if (isYtUrl) {
        const vidId = extractYouTubeVideoId(norm);
        if (vidId) {
          const customVid: YouTubeProxyVideoItem = {
            videoId: vidId,
            title: `YouTube Video (${vidId})`,
            author: 'YouTube Proxy Stream',
            thumbnail: `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg`,
            lengthSeconds: 240,
          };
          setActiveYtVideo(customVid);
          setYtVideos((prev) => [customVid, ...prev.filter((x) => x.videoId !== vidId)]);
        } else if (norm !== 'about:youtube') {
          try {
            const u = new URL(norm.startsWith('http') ? norm : 'https://www.youtube.com');
            const sq = u.searchParams.get('search_query') || u.searchParams.get('q');
            if (sq) {
              setYtQuery(sq);
              void searchYouTubeProxy(sq, gen);
            }
          } catch {
            // ignore
          }
        }
        setIsLoading(false);
      } else if (willUseGitHubHub) {
        const matchRepo = norm.match(/github\.com\/([^/]+\/[^/?#]+)/i);
        if (matchRepo?.[1]) {
          void openGitHubRepoDetail(matchRepo[1], gen);
        } else {
          void searchGitHubRepos(ghQuery, gen);
        }
        setIsLoading(false);
      } else if (willUseSmartSearch) {
        const q = decodeURIComponent(norm.replace('about:search?q=', '')) || 'GlassiumOS';
        void runSmartSearch(q, gen);
        setIsLoading(false);
      } else if (willLoadProxiedWebpage) {
        void loadProxiedWebpage(norm, effectiveNode, effectiveEngine, {
          expectedGen: gen,
          confirmedHostOverride: nextHost && confirmedSwHost === nextHost ? confirmedSwHost : null,
        });
      } else {
        setIsLoading(false);
      }

      if (options?.pushHistory !== false) {
        setHistory((prev) => [...prev.slice(0, historyIdx + 1), norm]);
        setHistoryIdx((prev) => prev + 1);
      }
    },
    [
      confirmedSwHost,
      engine,
      extractHostname,
      ghQuery,
      historyIdx,
      loadProxiedWebpage,
      openGitHubRepoDetail,
      relayNode,
      runSmartSearch,
      searchGitHubRepos,
      searchYouTubeProxy,
    ]
  );

  useEffect(() => {
    const isSafeNavUrl = (raw: string): boolean => {
      try {
        const parsed = new URL(raw.trim());
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    };

    const onMessage = (e: MessageEvent) => {
      if (!e.data || typeof e.data !== 'object') return;
      const frameWin = iframeRef.current?.contentWindow;
      if (!frameWin || e.source !== frameWin) return;

      // Same-origin SW proxy iframe is accepted ONLY when per-host opted-in, matching window.location.origin,
      // and loaded from a verified SW route; opaque sandboxed srcDoc iframe emits origin === 'null'.
      const currentHost = extractHostname(loadedUrl);
      const isSwMode =
        Boolean(swIframeSrc) &&
        isValidSwProxyRoute(swIframeSrc) &&
        Boolean(currentHost && confirmedSwHost === currentHost);
      const isSrcDocMode = !swIframeSrc && Boolean(proxiedSrcDoc);
      const originValid =
        (isSwMode && e.origin === window.location.origin) ||
        (isSrcDocMode && e.origin === 'null');
      if (!originValid) return;

      if (e.data.type === 'LIQUID_BROWSER_NAV' && typeof e.data.url === 'string') {
        if (!isSafeNavUrl(e.data.url)) return;
        navigateTo(e.data.url, true);
      } else if (e.data.type === 'LIQUID_BROWSER_URL_SYNC' && typeof e.data.url === 'string') {
        if (loadedUrl.startsWith('about:') || !isSafeNavUrl(e.data.url)) return;
        setAddress(e.data.url);
        setInputVal(e.data.url);
        setLoadedUrl(e.data.url);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [confirmedSwHost, extractHostname, isValidSwProxyRoute, loadedUrl, navigateTo, proxiedSrcDoc, swIframeSrc]);

  useEffect(() => {
    if (payload?.url && payload.url !== 'about:start') {
      navigateTo(payload.url, true, { engineOverride: payload.engine });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload?.url, payload?.engine]);

  const goBack = () => {
    if (historyIdx > 0) {
      const prevIdx = historyIdx - 1;
      const url = history[prevIdx];
      setHistoryIdx(prevIdx);
      const shouldForceRaw = !url.startsWith('about:search?q=');
      navigateTo(url, shouldForceRaw, { pushHistory: false });
    }
  };

  const goForward = () => {
    if (historyIdx < history.length - 1) {
      const nextIdx = historyIdx + 1;
      const url = history[nextIdx];
      setHistoryIdx(nextIdx);
      const shouldForceRaw = !url.startsWith('about:search?q=');
      navigateTo(url, shouldForceRaw, { pushHistory: false });
    }
  };

  const refreshPage = () => {
    const gen = ++loadGenRef.current;
    loadAbortRef.current?.abort();
    loadAbortRef.current = null;
    if (/(?:youtube\.com|youtu\.be)/i.test(loadedUrl) || loadedUrl === 'about:youtube') {
      void searchYouTubeProxy(ytQuery, gen);
    } else if (!forceRawIframe && (loadedUrl.includes('github.com') || loadedUrl.includes('github.io'))) {
      const matchRepo = loadedUrl.match(/github\.com\/([^/]+\/[^/?#]+)/i);
      if (matchRepo?.[1]) {
        void openGitHubRepoDetail(matchRepo[1], gen);
      } else {
        void searchGitHubRepos(ghQuery, gen);
      }
    } else if (loadedUrl.startsWith('about:search?q=')) {
      void runSmartSearch(decodeURIComponent(loadedUrl.replace('about:search?q=', '')), gen);
    } else if (!loadedUrl.startsWith('about:')) {
      void loadProxiedWebpage(loadedUrl, relayNode, engine, { expectedGen: gen });
    }
  };

  const handleCreateGcsSandbox = (target: string) => {
    const html = generateGcsStandaloneLauncherHtml(target);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    if (gcsBlobSandboxUrl) URL.revokeObjectURL(gcsBlobSandboxUrl);
    setGcsBlobSandboxUrl(URL.createObjectURL(blob));
  };

  const handleDownloadGcsLauncher = (target: string) => {
    const html = generateGcsStandaloneLauncherHtml(target);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'glassium-gcs-launcher.html';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const encodedProxyString = useMemo(() => {
    if (loadedUrl.startsWith('about:')) return loadedUrl;
    return engine === 'ultraviolet' ? encodeUltraviolet(loadedUrl) : encodeScramjet(loadedUrl);
  }, [engine, loadedUrl]);

  const isStartPage = loadedUrl === 'about:start';
  const isGcsGatewayPage = loadedUrl === 'about:gcs';
  const isYouTubeView = /(?:youtube\.com|youtu\.be)/i.test(loadedUrl) || loadedUrl === 'about:youtube';
  const isGitHubView = !forceRawIframe && (loadedUrl.includes('github.com') || loadedUrl.includes('github.io'));
  const isSmartSearchView = !forceRawIframe && loadedUrl.startsWith('about:search?q=');

  const skinAccent =
    browserSkin === 'opera-gx'
      ? { ring: 'focus-within:border-rose-500', accentBg: 'bg-rose-600 hover:bg-rose-500 text-white' }
      : browserSkin === 'firefox'
      ? { ring: 'focus-within:border-amber-400', accentBg: 'bg-amber-500 hover:bg-amber-400 text-slate-950' }
      : { ring: 'focus-within:border-cyan-400', accentBg: 'bg-cyan-400 hover:bg-cyan-300 text-slate-950' };

  const handleOpenNewTab = () => {
    const id = `tab-${Date.now()}`;
    setTabs((prev) => [...prev, { id, url: 'about:start', title: isJa ? '新しいタブ' : 'New Tab' }]);
    setActiveTabId(id);
    navigateTo('about:start', true, { pushHistory: false });
  };

  const handleCloseTab = (tabId: string) => {
    if (tabs.length <= 1) {
      navigateTo('about:start', true, { pushHistory: false });
      return;
    }
    const idx = tabs.findIndex((t) => t.id === tabId);
    const nextTabs = tabs.filter((t) => t.id !== tabId);
    setTabs(nextTabs);
    if (activeTabId === tabId) {
      const fallback = nextTabs[Math.max(0, idx - 1)] || nextTabs[0];
      setActiveTabId(fallback.id);
      navigateTo(fallback.url, true, { pushHistory: false });
    }
  };

  const isVerticalDock = !isMobileUI && browserLayoutMode === 'vertical-dock';
  const isMinimalBar = browserLayoutMode === 'minimal';
  const dockSpring = { type: 'spring' as const, stiffness: 390, damping: 32, mass: 0.85 };

  const activeTabObj = tabs.find((t) => t.id === activeTabId) || tabs[0];
  useWindowMorphDock({
    subtitle: activeTabObj?.title || (isJa ? 'ブラウザ' : 'Browser'),
    pillQuickActions: [
      { id: 'br-back', label: isJa ? '戻る' : 'Back', icon: 'ArrowLeft', onClick: goBack },
      { id: 'br-reload', label: isJa ? '再読み込み' : 'Reload', icon: 'RotateCw', onClick: refreshPage },
      { id: 'br-newtab', label: isJa ? '新しいタブ' : 'New Tab', icon: 'Plus', onClick: handleOpenNewTab },
    ],
    items: [
      { id: 'br-back', label: isJa ? '戻る' : 'Back', icon: 'ArrowLeft', onClick: goBack },
      { id: 'br-fwd', label: isJa ? '進む' : 'Forward', icon: 'ArrowRight', onClick: goForward },
      { id: 'br-reload', label: isJa ? '再読み込み' : 'Reload', icon: 'RotateCw', onClick: refreshPage },
      { id: 'br-home', label: isJa ? 'スタートページ' : 'Start Page', icon: 'Home', active: isStartPage, onClick: () => navigateTo('about:start') },
      { id: 'br-newtab', label: isJa ? '新しいタブ' : 'New Tab', icon: 'Plus', badge: tabs.length, onClick: handleOpenNewTab },
      {
        id: 'br-sidebar',
        label: isVerticalDock ? (isJa ? '上部バー表示' : 'Top Bar') : isJa ? '左サイドバー' : 'Left Sidebar',
        icon: 'PanelLeft',
        active: isVerticalDock,
        onClick: () => setBrowserLayoutMode((m) => (m === 'vertical-dock' ? 'floating-top' : 'vertical-dock')),
      },
      {
        id: 'br-bookmarks',
        label: isJa ? 'ブックマーク' : 'Bookmarks',
        icon: 'Star',
        active: showBookmarksBar,
        onClick: () => setShowBookmarksBar((v) => !v),
      },
      {
        id: 'br-settings',
        label: isJa ? 'ブラウザ設定' : 'Browser Settings',
        icon: 'Settings',
        active: showSettingsDrawer,
        onClick: () => setShowSettingsDrawer((v) => !v),
      },
    ],
  });

  const layoutModeItems = [
    { id: 'floating-top' as const, icon: 'PanelTop', label: isJa ? '上部バー' : 'Top Bar' },
    { id: 'vertical-dock' as const, icon: 'PanelLeft', label: isJa ? '左サイドバー' : 'Left Sidebar' },
    { id: 'minimal' as const, icon: 'Minimize2', label: isJa ? 'ミニマルモード' : 'Minimal Mode' },
  ];

  return (
    <LayoutGroup id="browser-hyperos-morph">
      <div
        className={`flex h-full w-full min-w-0 min-h-0 select-none ${
          isLight ? 'bg-slate-100 text-slate-900' : 'bg-[#0b101d] text-white'
        } ${isVerticalDock ? 'flex-row' : 'flex-col'}`}
      >
        {/* Left Sidebar uses Frosted Liquid Glass; Top Bar uses clean non-glass surface */}
        <motion.div
          layout
          layoutId="browser-unified-dock"
          transition={dockSpring}
          className={`${isVerticalDock ? 'os-glass-sidebar' : 'os-floating-glass-bar'} shrink-0 z-20 ${
            isVerticalDock
              ? 'w-[252px] m-2.5 mr-0 rounded-[24px] flex flex-col gap-2.5 p-2.5 min-h-0'
              : isMinimalBar
              ? 'mx-3 mt-2.5 mb-1.5 rounded-[18px] flex items-center gap-2 px-3 py-1.5'
              : 'mx-3 mt-2.5 mb-1.5 rounded-[18px] flex flex-col gap-2 p-2.5'
          }`}
        >
          {/* 1. Dynamic Spring Tabs Row + Real-time Layout Switcher */}
          {!isMinimalBar && (
            <div
              className={`flex gap-1.5 min-w-0 ${
                isVerticalDock ? 'flex-col overflow-y-auto max-h-48 pr-0.5' : 'items-center overflow-x-auto'
              }`}
            >
              <AnimatePresence mode="popLayout" initial={false}>
                {tabs.map((tab) => {
                  const isActive = tab.id === activeTabId;
                  return (
                    <motion.div
                      layout
                      key={tab.id}
                      initial={{ opacity: 0, scale: 0.88 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.84 }}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                      onClick={() => {
                        setActiveTabId(tab.id);
                        if (tab.url !== loadedUrl) {
                          navigateTo(tab.url, true, { pushHistory: false });
                        }
                      }}
                      className={`relative group px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center justify-between gap-2 cursor-pointer shrink-0 ${
                        isVerticalDock ? 'w-full' : 'max-w-[195px]'
                      } ${
                        isActive
                          ? isLight
                            ? 'text-slate-950 font-semibold'
                            : 'text-white font-semibold'
                          : isLight
                          ? 'text-slate-600 hover:text-slate-950 hover:bg-slate-900/[0.06]'
                          : 'text-white/65 hover:text-white hover:bg-white/[0.07]'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="browser-active-tab-pill"
                          transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                          className={`absolute inset-0 rounded-xl pointer-events-none ${
                            isLight
                              ? 'bg-white/85 border border-slate-900/10 shadow-sm'
                              : 'bg-white/15 border border-white/22 shadow-sm'
                          }`}
                        />
                      )}
                      <div className="relative z-10 flex items-center gap-1.5 min-w-0">
                        <MaterialSymbolIcon
                          name={tab.url.includes('youtube') ? 'smart_display' : tab.url === 'about:start' ? 'explore' : 'public'}
                          size={14}
                          className={isLight ? 'text-sky-600' : 'text-cyan-300'}
                        />
                        <span className="truncate">{tab.title}</span>
                      </div>
                      {tabs.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCloseTab(tab.id);
                          }}
                          aria-label={isJa ? 'タブを閉じる' : 'Close tab'}
                          className={`relative z-10 w-4 h-4 rounded-md flex items-center justify-center opacity-55 group-hover:opacity-100 cursor-pointer shrink-0 transition-colors ${
                            isLight ? 'hover:bg-slate-900/15' : 'hover:bg-white/20'
                          }`}
                        >
                          <MaterialSymbolIcon name="close" size={12} />
                        </button>
                      )}
                    </motion.div>
                  );
                })}
              </AnimatePresence>

              <motion.button
                layout
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.94 }}
                type="button"
                onClick={handleOpenNewTab}
                className={`${
                  isVerticalDock ? 'w-full py-1.5 justify-center gap-1 text-[11px]' : 'w-7 h-7 justify-center'
                } rounded-xl os-glass-btn flex items-center cursor-pointer shrink-0`}
                title={isJa ? '新しいタブ' : 'New Tab'}
                aria-label={isJa ? '新しいタブ' : 'New Tab'}
              >
                <MaterialSymbolIcon name="add" size={16} />
                {isVerticalDock && <span>{isJa ? '新しいタブ' : 'New Tab'}</span>}
              </motion.button>

              {/* Real-time Browser Layout Style Switcher & Skins (Top Bar) */}
              {!isVerticalDock && (
                <div className="ml-auto flex items-center gap-1 shrink-0 pl-2">
                  <div
                    className={`flex items-center gap-0.5 p-0.5 rounded-xl border ${
                      isLight
                        ? 'bg-slate-900/[0.06] border-slate-900/10'
                        : 'bg-black/25 border-white/12'
                    }`}
                  >
                    {layoutModeItems.map((lay) => {
                      const active = browserLayoutMode === lay.id;
                      return (
                        <button
                          key={lay.id}
                          type="button"
                          onClick={() => setBrowserLayoutMode(lay.id)}
                          title={lay.label}
                          className={`relative w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                            active
                              ? isLight
                                ? 'text-sky-700'
                                : 'text-cyan-200'
                              : isLight
                              ? 'text-slate-500 hover:text-slate-900'
                              : 'text-white/55 hover:text-white'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="browser-layout-pill"
                              transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                              className={`absolute inset-0 rounded-lg pointer-events-none ${
                                isLight
                                  ? 'bg-white shadow-sm border border-sky-500/30'
                                  : 'bg-cyan-400/22 border border-cyan-300/45'
                              }`}
                            />
                          )}
                          <span className="relative z-10 flex items-center justify-center overflow-hidden">
                            <Icon name={lay.icon} size={15} fluent={false} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div className={`w-px h-4 mx-0.5 ${isLight ? 'bg-slate-900/15' : 'bg-white/15'}`} />
                  {(
                    [
                      { id: 'chrome', icon: 'public', label: isJa ? 'Chrome スタイル' : 'Chrome Style' },
                      { id: 'opera-gx', icon: 'sports_esports', label: isJa ? 'Opera GX スタイル' : 'Opera GX Style' },
                      { id: 'firefox', icon: 'local_fire_department', label: isJa ? 'Firefox スタイル' : 'Firefox Style' },
                    ] as const
                  ).map((sk) => (
                    <button
                      key={sk.id}
                      type="button"
                      onClick={() => setBrowserSkin(sk.id)}
                      title={sk.label}
                      aria-label={sk.label}
                      className={`w-7 h-7 rounded-lg flex items-center justify-center overflow-hidden transition-colors cursor-pointer ${
                        browserSkin === sk.id
                          ? isLight
                            ? 'bg-slate-900/12 text-sky-700'
                            : 'bg-white/16 text-cyan-300'
                          : isLight
                          ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-900/[0.06]'
                          : 'text-white/50 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      <MaterialSymbolIcon name={sk.icon} size={15} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 2. Navigation Controls + Focus-Expanding Unified Omnibox + Bookmark & Settings Controls */}
          <div
            className={`flex gap-2 ${
              isVerticalDock ? 'flex-col' : 'items-center flex-1 min-w-0'
            }`}
          >
            <div className="flex items-center gap-0.5 shrink-0 justify-between">
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={goBack}
                  disabled={historyIdx === 0}
                  className={`w-8 h-8 rounded-xl flex items-center justify-center disabled:opacity-30 transition-colors cursor-pointer ${
                    isLight ? 'text-slate-700 hover:bg-slate-900/10' : 'text-white/80 hover:bg-white/10'
                  }`}
                  title={isJa ? '戻る' : 'Back'}
                  aria-label={isJa ? '戻る' : 'Back'}
                >
                  <MaterialSymbolIcon name="arrow_back" size={18} />
                </button>
                <button
                  type="button"
                  onClick={goForward}
                  disabled={historyIdx >= history.length - 1}
                  className={`w-8 h-8 rounded-xl flex items-center justify-center disabled:opacity-30 transition-colors cursor-pointer ${
                    isLight ? 'text-slate-700 hover:bg-slate-900/10' : 'text-white/80 hover:bg-white/10'
                  }`}
                  title={isJa ? '進む' : 'Forward'}
                  aria-label={isJa ? '進む' : 'Forward'}
                >
                  <MaterialSymbolIcon name="arrow_forward" size={18} />
                </button>
                <button
                  type="button"
                  onClick={refreshPage}
                  className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                    isLight ? 'text-slate-700 hover:bg-slate-900/10' : 'text-white/80 hover:bg-white/10'
                  }`}
                  title={isJa ? '再読み込み' : 'Reload'}
                  aria-label={isJa ? '再読み込み' : 'Reload'}
                >
                  <MaterialSymbolIcon
                    name="refresh"
                    size={18}
                    className={
                      isLoading ? (isLight ? 'animate-spin text-sky-600' : 'animate-spin text-cyan-300') : ''
                    }
                  />
                </button>
                <button
                  type="button"
                  onClick={() => navigateTo('about:start')}
                  className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                    isStartPage
                      ? isLight
                        ? 'bg-slate-900/12 text-slate-950'
                        : 'bg-white/16 text-white'
                      : isLight
                      ? 'text-slate-700 hover:bg-slate-900/10'
                      : 'text-white/80 hover:bg-white/10'
                  }`}
                  title={isJa ? 'ホーム' : 'Home'}
                  aria-label={isJa ? 'ホーム' : 'Home'}
                >
                  <MaterialSymbolIcon name="home" size={18} />
                </button>
              </div>

              {/* Real-time 3-Mode Layout Morph Switcher in Vertical Dock & Minimal Mode */}
              {(isVerticalDock || isMinimalBar) && (
                <div
                  className={`flex items-center gap-0.5 p-0.5 rounded-xl border ${
                    isLight
                      ? 'bg-slate-900/[0.06] border-slate-900/10'
                      : 'bg-black/25 border-white/12'
                  }`}
                >
                  {layoutModeItems.map((lay) => {
                    const active = browserLayoutMode === lay.id;
                    return (
                      <button
                        key={lay.id}
                        type="button"
                        onClick={() => setBrowserLayoutMode(lay.id)}
                        title={lay.label}
                        className={`relative w-7 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                          active
                            ? isLight
                              ? 'text-sky-700'
                              : 'text-cyan-200'
                            : isLight
                            ? 'text-slate-500 hover:text-slate-900'
                            : 'text-white/55 hover:text-white'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="browser-layout-pill"
                            transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                            className={`absolute inset-0 rounded-lg pointer-events-none ${
                              isLight
                                ? 'bg-white shadow-sm border border-sky-500/30'
                                : 'bg-cyan-400/22 border border-cyan-300/45'
                            }`}
                          />
                        )}
                        <span className="relative z-10 flex items-center justify-center overflow-hidden">
                          <Icon name={lay.icon} size={15} fluent={false} />
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Unified Glass Omnibox — Smoothly Expands on Focus */}
            <motion.form
              layout
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              onSubmit={(e) => {
                e.preventDefault();
                setOmniboxFocused(false);
                navigateTo(inputVal, true);
              }}
              className={`min-w-0 flex items-center gap-1.5 rounded-full os-glass-input ${skinAccent.ring} ${
                isVerticalDock
                  ? 'w-full px-3 py-1.5'
                  : omniboxFocused
                  ? 'flex-[2.4] px-4 py-2 shadow-lg ring-2 ring-cyan-400/35'
                  : 'flex-1 px-3 py-1.5'
              }`}
            >
              <MaterialSymbolIcon
                name={omniboxFocused || isStartPage ? 'search' : 'lock'}
                size={15}
                className={isLight ? 'text-emerald-600' : 'text-emerald-400'}
              />
              <input
                type="text"
                value={inputVal}
                onFocus={() => setOmniboxFocused(true)}
                onBlur={() => setOmniboxFocused(false)}
                onChange={(e) => setInputVal(e.target.value)}
                placeholder={isJa ? '検索またはURLを入力...' : 'Search or enter URL...'}
                className={`flex-1 min-w-0 bg-transparent text-xs outline-none ${
                  isLight
                    ? 'text-slate-900 placeholder-slate-500'
                    : 'text-white placeholder-white/45'
                }`}
              />
              {inputVal && omniboxFocused && (
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setInputVal('');
                  }}
                  aria-label={isJa ? '入力をクリア' : 'Clear input'}
                  className={`w-5 h-5 rounded-full flex items-center justify-center cursor-pointer shrink-0 ${
                    isLight ? 'text-slate-500 hover:bg-slate-900/10' : 'text-white/50 hover:bg-white/15'
                  }`}
                >
                  <MaterialSymbolIcon name="close" size={13} />
                </button>
              )}
              <button
                type="button"
                onClick={toggleCurrentBookmark}
                className={`w-6 h-6 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                  isCurrentBookmarked
                    ? 'text-amber-400'
                    : isLight
                    ? 'text-slate-400 hover:text-slate-800'
                    : 'text-white/45 hover:text-white'
                }`}
                title={isJa ? 'ブックマークに追加/解除' : 'Toggle Bookmark'}
                aria-label={isJa ? 'ブックマークに追加/解除' : 'Toggle Bookmark'}
              >
                <MaterialSymbolIcon
                  name={isCurrentBookmarked ? 'star' : 'star_outline'}
                  size={15}
                />
              </button>
              <button
                type="submit"
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer shrink-0 ${skinAccent.accentBg}`}
              >
                {isJa ? '開く' : 'Go'}
              </button>
            </motion.form>

            {/* Compact Bookmarks Toggle + SW Engine Toggle + Settings Drawer */}
            <div className={`flex items-center gap-1.5 shrink-0 ${isVerticalDock ? 'flex-wrap' : ''}`}>
              <button
                type="button"
                onClick={() => setShowBookmarksBar((v) => !v)}
                className={`h-8 px-2.5 rounded-xl border text-xs flex items-center gap-1 transition-colors cursor-pointer ${
                  showBookmarksBar
                    ? isLight
                      ? 'bg-amber-400/25 border-amber-500/45 text-amber-800'
                      : 'bg-amber-400/20 border-amber-300/40 text-amber-200'
                    : 'os-glass-btn'
                }`}
                title={isJa ? 'ブックマークバー表示切替' : 'Toggle Bookmarks Bar'}
                aria-label={isJa ? 'ブックマークバー表示切替' : 'Toggle Bookmarks Bar'}
              >
                <MaterialSymbolIcon name="bookmarks" size={16} />
                {isVerticalDock && (
                  <span className="text-[11px] font-medium">{isJa ? 'ブックマーク' : 'Bookmarks'}</span>
                )}
              </button>

              {!isMinimalBar && !omniboxFocused && (
                <div
                  className={`hidden sm:flex items-center rounded-xl border p-0.5 ${
                    isLight
                      ? 'bg-slate-900/[0.06] border-slate-900/12'
                      : 'bg-black/35 border-white/12'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setEngine('scramjet');
                      configureServiceWorkerWisp(wispServer, 'scramjet', relayNode, getDefaultBareUrl());
                      if (!loadedUrl.startsWith('about:')) void loadProxiedWebpage(loadedUrl, relayNode, 'scramjet');
                    }}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      engine === 'scramjet'
                        ? 'bg-cyan-400 text-slate-950'
                        : isLight
                        ? 'text-slate-600 hover:text-slate-950'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    Scramjet
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEngine('ultraviolet');
                      configureServiceWorkerWisp(wispServer, 'ultraviolet', relayNode, getDefaultBareUrl());
                      if (!loadedUrl.startsWith('about:')) void loadProxiedWebpage(loadedUrl, relayNode, 'ultraviolet');
                    }}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      engine === 'ultraviolet'
                        ? 'bg-indigo-400 text-slate-950'
                        : isLight
                        ? 'text-slate-600 hover:text-slate-950'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    Ultraviolet
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowSettingsDrawer((v) => !v)}
                className={`h-8 px-2.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  showSettingsDrawer
                    ? isLight
                      ? 'bg-sky-500/20 border-sky-500/45 text-sky-900'
                      : 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                    : 'os-glass-btn'
                }`}
                title={isJa ? 'ブラウザ設定・接続診断' : 'Browser Settings & Diagnostics'}
                aria-label={isJa ? 'ブラウザ設定・接続診断' : 'Browser Settings & Diagnostics'}
              >
                <MaterialSymbolIcon name="tune" size={16} />
                <span className="hidden md:inline tabular-nums">{latency}ms</span>
              </button>
            </div>
          </div>

          {/* 3. Smooth Inline Collapsible Bookmarks Bar */}
          <AnimatePresence initial={false}>
            {showBookmarksBar && (
              <motion.div
                layout
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                className="overflow-hidden"
              >
                <div
                  className={`flex gap-1.5 pt-2 border-t ${
                    isLight ? 'border-slate-900/10' : 'border-white/12'
                  } ${isVerticalDock ? 'flex-col overflow-y-auto max-h-40' : 'items-center overflow-x-auto'}`}
                >
                  {bookmarks.map((bm) => (
                    <div
                      key={bm.url}
                      className={`group flex items-center gap-1 pl-2.5 pr-1.5 py-1 rounded-xl border text-[11px] shrink-0 transition-colors ${
                        isLight
                          ? 'bg-white/75 hover:bg-white border-slate-900/10 text-slate-800'
                          : 'bg-white/[0.08] hover:bg-white/16 border-white/12 text-white/90'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => navigateTo(bm.url)}
                        className="flex items-center gap-1.5 cursor-pointer whitespace-nowrap min-w-0"
                      >
                        <MaterialSymbolIcon name="bookmark" size={13} className="text-amber-400" />
                        <span className="truncate max-w-[120px]">{bm.title}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setBookmarks((prev) => prev.filter((item) => item.url !== bm.url))}
                        className={`w-4 h-4 rounded-md flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer ${
                          isLight ? 'hover:bg-slate-900/10 text-slate-500' : 'hover:bg-white/20 text-white/60'
                        }`}
                        title={isJa ? '削除' : 'Remove'}
                        aria-label={isJa ? 'ブックマークを削除' : 'Remove bookmark'}
                      >
                        <MaterialSymbolIcon name="close" size={11} />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={toggleCurrentBookmark}
                    className={`px-2 py-1 rounded-xl border text-[11px] flex items-center gap-1 cursor-pointer shrink-0 transition-colors ${
                      isLight
                        ? 'border-dashed border-slate-900/20 text-slate-600 hover:bg-white/70'
                        : 'border-dashed border-white/20 text-white/65 hover:bg-white/10'
                    }`}
                  >
                    <MaterialSymbolIcon
                      name={isCurrentBookmarked ? 'bookmark_remove' : 'bookmark_add'}
                      size={13}
                    />
                    <span>{isCurrentBookmarked ? (isJa ? '解除' : 'Remove') : isJa ? '現在ページを追加' : 'Add Current'}</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

        {/* Main Column Wrapper for Floating Settings Drawer + Viewport */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 relative">
          {/* 4. Floating Liquid Glass Browser Settings & Proxy Diagnostics Drawer */}
          <AnimatePresence>
            {showSettingsDrawer && (
              <motion.div
                initial={{ opacity: 0, y: -10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.98 }}
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="os-floating-glass-bar mx-3 mb-2 p-4 rounded-[22px] text-xs space-y-3 shrink-0 z-10"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MaterialSymbolIcon
                      name="dns"
                      size={18}
                      className={isLight ? 'text-sky-600' : 'text-cyan-300'}
                    />
                    <span className="font-bold">
                      {isJa ? 'ブラウザ設定・プロキシ接続診断' : 'Browser Settings & Proxy Diagnostics'}
                    </span>
                    <span className={`text-[11px] font-mono ${isLight ? 'text-slate-500' : 'text-white/55'}`}>
                      {wispModeLabel}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void runBackendDiagnostics()}
                      disabled={isDiagnosing}
                      className="px-3 py-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap"
                    >
                      <MaterialSymbolIcon name="network_check" size={15} />
                      <span>
                        {isDiagnosing
                          ? isJa
                            ? '診断中...'
                            : 'Diagnosing...'
                          : isJa
                          ? '接続テスト実行'
                          : 'Run Connection Test'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSettingsDrawer(false)}
                      aria-label={isJa ? '設定パネルを閉じる' : 'Close settings panel'}
                      className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer ${
                        isLight ? 'hover:bg-slate-900/10 text-slate-600' : 'hover:bg-white/10 text-white/60 hover:text-white'
                      }`}
                    >
                      <MaterialSymbolIcon name="close" size={16} />
                    </button>
                  </div>
                </div>

                {/* Inline UI Layout Switcher inside Settings Drawer */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`text-[11px] font-semibold ${isLight ? 'text-slate-600' : 'text-white/60'}`}>
                    {isJa ? 'UIレイアウト:' : 'UI Layout:'}
                  </span>
                  {layoutModeItems.map((lay) => (
                    <button
                      key={lay.id}
                      type="button"
                      onClick={() => setBrowserLayoutMode(lay.id)}
                      className={`px-2.5 py-1 rounded-xl border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                        browserLayoutMode === lay.id
                          ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                          : 'os-glass-btn'
                      }`}
                    >
                      <Icon name={lay.icon} size={14} fluent={false} />
                      <span>{lay.label}</span>
                    </button>
                  ))}
                </div>

                {proxyDiagnostic && (
                  <div
                    className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                      proxyDiagnostic.ok
                        ? isLight
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-950'
                          : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-100'
                        : isLight
                        ? 'bg-rose-500/15 border-rose-500/40 text-rose-950'
                        : 'bg-rose-500/15 border-rose-400/35 text-rose-100'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <div className="font-bold flex items-center gap-1.5">
                        <MaterialSymbolIcon
                          name={proxyDiagnostic.ok ? 'check_circle' : 'error'}
                          size={16}
                        />
                        <span>
                          {isJa ? proxyDiagnostic.titleJa : proxyDiagnostic.titleEn} (
                          {proxyDiagnostic.errorType.toUpperCase()})
                        </span>
                      </div>
                      <div className="text-[11px] opacity-85">
                        {isJa ? proxyDiagnostic.detailJa : proxyDiagnostic.detailEn}
                      </div>
                    </div>
                    <span className="font-mono text-[11px] opacity-75">{proxyDiagnostic.healthUrl}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <div className={`text-[11px] font-semibold ${isLight ? 'text-slate-600' : 'text-white/60'}`}>
                      {isJa ? '中継モード' : 'Relay Node'}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {PROXY_RELAY_SERVERS.map((srv) => (
                        <button
                          key={srv.id}
                          type="button"
                          onClick={() => {
                            setRelayNode(srv.id);
                            if (!loadedUrl.startsWith('about:')) {
                              setForceRawIframe(true);
                              void loadProxiedWebpage(loadedUrl, srv.id, engine);
                            }
                          }}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] transition-colors cursor-pointer ${
                            relayNode === srv.id
                              ? 'bg-cyan-400 text-slate-950 border-cyan-300 font-bold'
                              : 'os-glass-btn'
                          }`}
                        >
                          {srv.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className={`text-[11px] font-semibold ${isLight ? 'text-slate-600' : 'text-white/60'}`}>
                      {isJa ? 'Wisp サーバー URL' : 'Wisp Server URL'}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={customWispInput}
                        onChange={(e) => setCustomWispInput(e.target.value)}
                        placeholder={wispServer}
                        className="flex-1 os-glass-input rounded-xl px-3 py-1.5 text-[11px] font-mono outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (customWispInput.trim()) {
                            void handleSelectWispServer(customWispInput.trim());
                            setCustomWispInput('');
                          }
                        }}
                        className="px-3 py-1.5 rounded-xl os-glass-btn font-semibold text-[11px] cursor-pointer whitespace-nowrap"
                      >
                        {isJa ? '適用' : 'Apply'}
                      </button>
                    </div>
                  </div>
                </div>

                {logs.length > 0 && (
                  <div
                    className={`rounded-xl p-2 font-mono text-[10px] max-h-20 overflow-y-auto space-y-0.5 ${
                      isLight ? 'bg-slate-900/10 text-slate-700' : 'bg-black/45 text-white/75'
                    }`}
                  >
                    {logs.map((log, idx) => (
                      <div key={idx} className="truncate">
                        <span className="opacity-50">[{log.time}]</span> {log.text}
                      </div>
                    ))}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Main Browser Viewport */}
          <div className={`flex-1 relative min-w-0 min-h-0 overflow-hidden ${isLight ? 'bg-slate-100' : 'bg-zinc-950'}`}>
        {isImage ? (
          <div className="h-full w-full flex items-center justify-center bg-zinc-900 overflow-auto p-4">
            <img src={loadedUrl} alt={address} referrerPolicy="no-referrer" className="max-w-full max-h-full object-contain shadow-2xl" />
          </div>
        ) : isYouTubeView ? (
          /* Clean Material Symbols YouTube Proxy Hub */
          <div className="h-full w-full overflow-y-auto p-4 md:p-6 bg-zinc-950 text-white space-y-5">
            <div className="max-w-5xl mx-auto space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-rose-600 flex items-center justify-center text-white">
                    <MaterialSymbolIcon name="smart_display" size={20} />
                  </div>
                  <div>
                    <div className="text-base font-bold">YouTube Proxy</div>
                    <p className="text-[11px] text-white/55">{isJa ? '動画検索・URL指定でプロキシ再生' : 'Search or enter URL to play via proxy'}</p>
                  </div>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void searchYouTubeProxy(ytQuery);
                  }}
                  className="flex items-center gap-2 flex-1 max-w-md"
                >
                  <input
                    type="text"
                    value={ytQuery}
                    onChange={(e) => setYtQuery(e.target.value)}
                    placeholder={isJa ? 'YouTube動画を検索 / URL入力...' : 'Search YouTube videos or enter URL...'}
                    className="flex-1 bg-black/60 border border-white/15 rounded-xl px-3.5 py-2 text-xs text-white outline-none focus:border-rose-500"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs transition cursor-pointer shrink-0"
                  >
                    {ytLoading ? (isJa ? '検索中...' : 'Searching...') : (isJa ? '検索' : 'Search')}
                  </button>
                </form>
              </div>

              <div className="rounded-2xl overflow-hidden border border-white/15 bg-black shadow-2xl">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-zinc-900 border-b border-white/10">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{activeYtVideo.title}</div>
                    <div className="text-[11px] text-white/55">{activeYtVideo.author}</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(
                      [
                        { id: 'nocookie', label: 'NoCookie' },
                        { id: 'invidious', label: 'Invidious' },
                        { id: 'piped', label: 'Piped' },
                      ] as const
                    ).map((srv) => (
                      <button
                        key={srv.id}
                        type="button"
                        onClick={() => setYtEmbedServer(srv.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                          ytEmbedServer === srv.id ? 'bg-rose-600 text-white' : 'bg-white/10 text-white/70 hover:bg-white/20'
                        }`}
                      >
                        {srv.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="aspect-video w-full bg-black">
                  <iframe
                    key={`${activeYtVideo.videoId}-${ytEmbedServer}`}
                    src={
                      ytEmbedServer === 'nocookie'
                        ? `https://www.youtube-nocookie.com/embed/${activeYtVideo.videoId}?autoplay=1&rel=0`
                        : ytEmbedServer === 'invidious'
                        ? `https://inv.nadeko.net/embed/${activeYtVideo.videoId}?autoplay=1`
                        : `https://piped.video/embed/${activeYtVideo.videoId}?autoplay=1`
                    }
                    title={activeYtVideo.title}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                    allowFullScreen
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {ytVideos.map((vid) => {
                  const isCurrent = vid.videoId === activeYtVideo.videoId;
                  return (
                    <button
                      key={vid.videoId}
                      type="button"
                      onClick={() => setActiveYtVideo(vid)}
                      className={`text-left rounded-xl overflow-hidden border transition cursor-pointer flex flex-col ${
                        isCurrent ? 'border-rose-500 bg-rose-500/15' : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'
                      }`}
                    >
                      <div className="aspect-video w-full bg-zinc-900 relative overflow-hidden">
                        <img src={vid.thumbnail} alt={vid.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                      </div>
                      <div className="p-3">
                        <div className="text-xs font-bold text-white line-clamp-2">{vid.title}</div>
                        <div className="text-[11px] text-white/55 mt-1">{vid.author}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : isGcsGatewayPage ? (
          <div className="h-full w-full overflow-y-auto p-6 md:p-8 bg-zinc-950 text-white space-y-6">
            <div className="max-w-3xl mx-auto space-y-6">
              <div className="border-b border-white/10 pb-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold">Cloud Storage Gateway &amp; Sandbox Launcher</h2>
                  <p className="text-xs text-white/60 mt-1">
                    {isJa
                      ? 'storage.googleapis.com バケットや任意URLのスタンドアロンHTMLランチャーを生成します。'
                      : 'Generate standalone HTML launchers for storage.googleapis.com buckets or custom URLs.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDownloadGcsLauncher(gcsCustomTargetUrl)}
                  className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-xs transition flex items-center gap-1.5 cursor-pointer"
                >
                  <MaterialSymbolIcon name="download" size={16} />
                  <span>{isJa ? 'HTMLランチャー保存' : 'Save HTML Launcher'}</span>
                </button>
              </div>

              <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3">
                <div className="text-xs font-bold text-cyan-300">
                  {isJa ? 'storage.googleapis.com バケットをプロキシで開く' : 'Open storage.googleapis.com bucket via proxy'}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={gcsBucketInput}
                    onChange={(e) => setGcsBucketInput(e.target.value)}
                    className="flex-1 bg-black/60 border border-white/15 rounded-xl px-3 py-2 text-xs text-white outline-none font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigateTo(gcsBucketInput, true, { nodeOverride: 'gcs-gateway' });
                    }}
                    className="px-4 py-2 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs shrink-0 hover:bg-cyan-300 transition cursor-pointer"
                  >
                    {isJa ? '開く' : 'Open'}
                  </button>
                </div>
              </div>

              <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3">
                <div className="text-xs font-bold text-amber-300">
                  {isJa
                    ? '任意サイトを隔離サンドボックス / 非隔離 SW プロキシで起動'
                    : 'Launch custom site in Isolated Sandbox / Non-Isolated SW Proxy'}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={gcsCustomTargetUrl}
                    onChange={(e) => setGcsCustomTargetUrl(e.target.value)}
                    className="flex-1 bg-black/60 border border-white/15 rounded-xl px-3 py-2 text-xs text-white outline-none font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => handleCreateGcsSandbox(gcsCustomTargetUrl)}
                    className="px-4 py-2 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs shrink-0 hover:bg-amber-300 transition cursor-pointer"
                  >
                    {isJa ? '隔離サンドボックス起動' : 'Launch Isolated Sandbox'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigateTo(gcsCustomTargetUrl, true, { nodeOverride: 'wisp-mux' });
                    }}
                    className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs shrink-0 transition cursor-pointer"
                  >
                    {isJa ? 'SWプロキシ（非隔離・要確認）' : 'SW Proxy (Same-Origin)'}
                  </button>
                </div>

                {gcsBlobSandboxUrl && (
                  <div className="mt-4 rounded-xl overflow-hidden border border-white/15 bg-black h-80 flex flex-col">
                    <div className="px-3 py-1.5 bg-zinc-900 border-b border-white/10 flex items-center justify-between text-[11px]">
                      <span className="text-emerald-400 font-mono">
                        {isJa
                          ? `隔離サンドボックス実行中 · 不透明オリジン (${gcsCustomTargetUrl})`
                          : `Isolated Sandbox Active · Opaque Origin (${gcsCustomTargetUrl})`}
                      </span>
                      <button type="button" onClick={() => setGcsBlobSandboxUrl(null)} className="text-white/60 hover:text-white cursor-pointer">
                        {isJa ? '閉じる' : 'Close'}
                      </button>
                    </div>
                    <iframe
                      src={gcsBlobSandboxUrl}
                      className="flex-1 w-full border-0 bg-white"
                      title="gcs-sandbox"
                      referrerPolicy="no-referrer"
                      sandbox="allow-scripts allow-forms allow-popups"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : isStartPage ? (
          /* Clean Material Symbols Start Page */
          <div className="h-full w-full overflow-y-auto p-6 md:p-10 flex flex-col items-center justify-center">
            <div className="w-full max-w-3xl space-y-8">
              <div className="text-center space-y-2">
                <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-cyan-500/20 border border-cyan-400/30 text-cyan-300 mb-1">
                  <MaterialSymbolIcon name="public" size={30} />
                </div>
                <h1 className="text-2xl font-bold tracking-tight text-white">Glassium Browser</h1>
                <p className="text-xs text-white/55">
                  Isolated Proxy Sandbox · Render Relay (SW Mode Opt-In)
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (inputVal.trim()) navigateTo(inputVal, true);
                }}
                className="flex items-center gap-3 rounded-2xl bg-white/[0.05] hover:bg-white/[0.08] border border-white/15 focus-within:border-cyan-400 px-4 py-3 shadow-xl transition"
              >
                <MaterialSymbolIcon name="search" size={20} className="text-cyan-300" />
                <input
                  type="text"
                  value={inputVal}
                  onChange={(e) => setInputVal(e.target.value)}
                  placeholder={isJa ? 'Web検索、roblox.com、monochrome.tf、またはURLを入力...' : 'Search the web or enter roblox.com, monochrome.tf, or URL...'}
                  className="w-full bg-transparent text-sm text-white placeholder-white/35 outline-none"
                  autoFocus
                />
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-bold shrink-0 transition cursor-pointer"
                >
                  {isJa ? '接続' : 'Go'}
                </button>
              </form>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {SPEED_DIAL.map((item) => (
                  <button
                    key={item.url}
                    type="button"
                    onClick={() => navigateTo(item.url, true)}
                    className="p-3.5 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/10 transition text-left flex flex-col justify-between h-24 group cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-xl bg-white/[0.06] flex items-center justify-center text-cyan-300 group-hover:bg-cyan-400/20 transition">
                      <MaterialSymbolIcon name={item.icon} size={18} />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">{item.label}</div>
                      <div className="text-[10px] text-white/45 truncate">{isJa ? item.descJa : item.descEn}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : isGitHubView ? (
          <div className="h-full w-full overflow-y-auto p-6 space-y-6 bg-zinc-950 text-white">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <h2 className="text-base font-bold">GitHub Explorer</h2>
                <p className="text-xs text-white/50">{isJa ? 'リポジトリ検索とREADME参照' : 'Search repositories & read README'}</p>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void searchGitHubRepos(ghQuery);
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={ghQuery}
                  onChange={(e) => setGhQuery(e.target.value)}
                  className="bg-black/50 border border-white/15 rounded-xl px-3 py-1.5 text-xs text-white outline-none w-48"
                />
                <button type="submit" className="px-3 py-1.5 rounded-xl bg-cyan-400 text-slate-950 text-xs font-bold cursor-pointer">
                  {isJa ? '検索' : 'Search'}
                </button>
              </form>
            </div>

            {selectedRepoReadme ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setSelectedRepoReadme(null)}
                    className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <MaterialSymbolIcon name="arrow_back" size={16} />
                    <span>{isJa ? '一覧に戻る' : 'Back to List'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigateTo(selectedRepoReadme.url, true);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-cyan-500/20 text-cyan-300 text-xs cursor-pointer"
                  >
                    {isJa ? 'プロキシで開く' : 'Open via Proxy'}
                  </button>
                </div>
                <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2">
                  <div className="text-sm font-bold text-cyan-300">{selectedRepoReadme.name}</div>
                  <pre className="text-xs text-white/80 whitespace-pre-wrap font-mono leading-relaxed max-h-[55vh] overflow-y-auto">
                    {selectedRepoReadme.content}
                  </pre>
                </div>
              </div>
            ) : ghLoading ? (
              <div className="py-16 text-center text-xs text-white/50">{isJa ? 'リポジトリを取得中...' : 'Loading repositories...'}</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {ghRepos.map((repo) => (
                  <button
                    key={repo.id}
                    type="button"
                    onClick={() => void openGitHubRepoDetail(repo.full_name)}
                    className="p-4 rounded-2xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 text-left cursor-pointer transition flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-cyan-300">{repo.full_name}</span>
                        <span className="text-[11px] font-mono text-amber-300 tabular-nums">★ {repo.stargazers_count.toLocaleString()}</span>
                      </div>
                      <p className="text-xs text-white/65 mt-1 line-clamp-2">{repo.description}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : isSmartSearchView ? (
          <div className="h-full w-full overflow-y-auto p-6 space-y-6 bg-zinc-950 text-white">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h2 className="text-base font-bold text-cyan-300">Smart Search</h2>
                <p className="text-xs text-white/50">{isJa ? `検索語句: ${inputVal || 'GlassiumOS'}` : `Query: ${inputVal || 'GlassiumOS'}`}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const q = loadedUrl.replace(/^about:search\?q=/, '');
                  navigateTo(`https://html.duckduckgo.com/html/?q=${q}`, true);
                }}
                className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-300 text-xs font-semibold cursor-pointer"
              >
                {isJa ? 'DuckDuckGo で開く' : 'Open in DuckDuckGo'}
              </button>
            </div>

            {searchLoading ? (
              <div className="py-12 text-center text-xs text-white/50">{isJa ? '検索結果を取得中...' : 'Fetching results...'}</div>
            ) : (
              <div className="space-y-4">
                {wikiArticle && (
                  <div className="p-5 rounded-2xl bg-white/[0.04] border border-cyan-400/25 space-y-2">
                    <h3 className="text-base font-bold">{wikiArticle.title}</h3>
                    <p className="text-xs text-white/80 leading-relaxed whitespace-pre-wrap">{wikiArticle.extract}</p>
                  </div>
                )}
                <div className="divide-y divide-white/10 border-t border-b border-white/10">
                  {wikiResults.map((item) => (
                    <button
                      key={item.pageid}
                      type="button"
                      onClick={() => void runSmartSearch(item.title)}
                      className="w-full text-left py-3.5 px-2 hover:bg-white/[0.04] cursor-pointer transition"
                    >
                      <div className="text-sm font-bold text-cyan-300">{item.title}</div>
                      <p className="text-xs text-white/65 mt-1">{item.snippet}...</p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Active Webpage Viewport with Clean Status Header & Detailed Proxy Error Screen */
          <div className="h-full w-full relative bg-zinc-950 flex flex-col">
            <div className="px-3 py-1.5 bg-zinc-900/90 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/65 shrink-0">
              <span className="truncate font-mono">
                {activeNodeLabel} · {loadedUrl}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const nextEng: ProxyEngine = engine === 'scramjet' ? 'ultraviolet' : 'scramjet';
                    setEngine(nextEng);
                    void loadProxiedWebpage(loadedUrl, relayNode, nextEng);
                  }}
                  className="px-2.5 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] cursor-pointer"
                >
                  {engine === 'scramjet'
                    ? (isJa ? 'Ultraviolet で再読込' : 'Reload with Ultraviolet')
                    : (isJa ? 'Scramjet で再読込' : 'Reload with Scramjet')}
                </button>
                <button
                  type="button"
                  onClick={() => void runBackendDiagnostics().then(() => setShowSettingsDrawer(true))}
                  className="px-2.5 py-0.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/30 text-cyan-300 text-[11px] cursor-pointer"
                >
                  {isJa ? '接続診断' : 'Diagnostics'}
                </button>
              </div>
            </div>

            <div className="flex-1 relative bg-white min-h-0">
              {isLoading && (
                <div className="absolute inset-0 z-20 bg-zinc-950/85 backdrop-blur-sm flex flex-col items-center justify-center gap-2.5 text-xs text-cyan-300">
                  <MaterialSymbolIcon name="progress_activity" size={28} className="animate-spin" />
                  <span>
                    {isJa
                      ? `${engine.toUpperCase()} プロキシ経由で読み込み中 (${loadedUrl})`
                      : `Loading via ${engine.toUpperCase()} proxy (${loadedUrl})`}
                  </span>
                </div>
              )}

              {pendingSwConfirmUrl ? (
                <div className="h-full w-full flex items-center justify-center p-6 bg-zinc-950/95 text-white">
                  <div className="max-w-lg w-full rounded-2xl border border-amber-400/35 bg-zinc-900/95 p-5 space-y-4">
                    <div className="flex items-start gap-3">
                      <Icon name="ShieldAlert" size={20} fluent={false} className="text-amber-300 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <h3 className="text-sm font-bold text-amber-200">
                          {isJa
                            ? 'Service Worker プロキシは同一オリジンで動作します（非サンドボックス）'
                            : 'Service Worker Proxy Runs Same-Origin (Not Sandboxed)'}
                        </h3>
                        <p className="text-xs text-white/75 leading-relaxed">
                          {isJa
                            ? 'Service Worker 制御のため allow-same-origin が必須となり、開いたサイトのスクリプトから GlassiumOS の localStorage に到達可能になります。この許可は対象ホスト限りで、別ホストへ遷移すると自動解除されます。通常は隔離モード（srcDoc・不透明オリジン）での閲覧を推奨します。'
                            : 'Browser Service Worker interception requires allow-same-origin, which lets loaded scripts access GlassiumOS localStorage. This approval applies only to the current host and resets on navigation. Use the isolated srcDoc proxy mode unless you explicitly trust the destination.'}
                        </p>
                        <div className="text-[11px] font-mono text-white/55 truncate pt-1">
                          {pendingSwConfirmUrl}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          const target = pendingSwConfirmUrl;
                          setRelayNode('auto');
                          setConfirmedSwHost(null);
                          setPendingSwConfirmUrl('');
                          void loadProxiedWebpage(target, 'auto', engine, { confirmedHostOverride: null });
                        }}
                        className="px-3.5 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs hover:bg-emerald-400 transition cursor-pointer"
                      >
                        {isJa ? '安全な隔離モード（srcDoc）で開く' : 'Open in Isolated Mode (srcDoc)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const target = pendingSwConfirmUrl;
                          const targetHost = extractHostname(target);
                          if (!targetHost) return;
                          setConfirmedSwHost(targetHost);
                          setPendingSwConfirmUrl('');
                          void loadProxiedWebpage(target, pendingSwConfirmNode, engine, {
                            confirmedHostOverride: targetHost,
                          });
                        }}
                        className="px-3.5 py-2 rounded-xl border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 font-semibold text-xs transition cursor-pointer"
                      >
                        {isJa ? 'リスクを理解してこのホストのみ SW 起動' : 'Proceed with Same-Origin SW (This Host Only)'}
                      </button>
                    </div>
                  </div>
                </div>
              ) : swIframeSrc && confirmedSwHost && extractHostname(loadedUrl) === confirmedSwHost ? (
                <div className="h-full w-full flex flex-col">
                  <div className="px-3 py-1.5 bg-amber-950/90 border-b border-amber-400/30 flex items-center justify-between gap-2 text-[11px] text-amber-100 shrink-0">
                    <span className="truncate">
                      {isJa
                        ? `非隔離 SW プロキシ実行中（同一オリジン · ${confirmedSwHost}）: 機密操作を行う場合は隔離モードへ切り替えてください`
                        : `Non-Isolated SW Proxy Active (Same-Origin · ${confirmedSwHost}): Switch to Isolated Mode for untrusted sites`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmedSwHost(null);
                        setSwIframeSrc('');
                        setRelayNode('auto');
                        if (loadedUrl && !loadedUrl.startsWith('about:')) {
                          void loadProxiedWebpage(loadedUrl, 'auto', engine, { confirmedHostOverride: null });
                        }
                      }}
                      className="px-2 py-0.5 rounded bg-emerald-500 text-slate-950 font-bold text-[10px] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isJa ? '隔離モードへ切替' : 'Switch to Isolated'}
                    </button>
                  </div>
                  <iframe
                    ref={iframeRef}
                    src={swIframeSrc}
                    referrerPolicy="no-referrer"
                    onLoad={() => {
                      if (activeRenderGenRef.current === loadGenRef.current) setIsLoading(false);
                    }}
                    onError={() => {
                      if (activeRenderGenRef.current === loadGenRef.current) {
                        setFrameError(true);
                        void runBackendDiagnostics(loadGenRef.current);
                      }
                    }}
                    className="flex-1 w-full border-0 bg-white"
                    title="wisp-sw-proxy-browser"
                    sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                  />
                </div>
              ) : (
                <iframe
                  ref={iframeRef}
                  srcDoc={proxiedSrcDoc}
                  referrerPolicy="no-referrer"
                  onLoad={() => {
                    if (activeRenderGenRef.current === loadGenRef.current) setIsLoading(false);
                  }}
                  className="h-full w-full border-0 bg-white"
                  title="proxy-browser-srcdoc"
                  sandbox="allow-scripts allow-forms allow-popups"
                />
              )}

              {frameError && (
                <div className="absolute inset-0 z-30 bg-zinc-950/95 flex flex-col items-center justify-center p-6 text-center space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-400/30 text-rose-300 flex items-center justify-center">
                    <MaterialSymbolIcon name="warning" size={26} />
                  </div>
                  <div className="max-w-lg space-y-1.5">
                    <h2 className="text-base font-bold text-white">
                      {proxyDiagnostic
                        ? isJa
                          ? proxyDiagnostic.titleJa
                          : proxyDiagnostic.titleEn
                        : isJa
                        ? 'プロキシ読み込みエラー'
                        : 'Proxy Load Error'}
                    </h2>
                    <p className="text-xs text-white/70 leading-relaxed">
                      {proxyDiagnostic
                        ? isJa
                          ? proxyDiagnostic.detailJa
                          : proxyDiagnostic.detailEn
                        : isJa
                        ? `${loadedUrl} の取得に失敗しました。原因を診断するか別の中継エンジンをお試しください。`
                        : `Failed to fetch ${loadedUrl}. Diagnose the cause or try another relay engine.`}
                    </p>
                    {proxyDiagnostic && (
                      <div className="text-[11px] font-mono text-white/45 pt-1">
                        {isJa ? '原因区分' : 'Category'}: {proxyDiagnostic.errorType} · {proxyDiagnostic.healthUrl}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => void runBackendDiagnostics()}
                      disabled={isDiagnosing}
                      className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <MaterialSymbolIcon name="network_check" size={15} />
                      <span>{isDiagnosing ? (isJa ? '診断中...' : 'Diagnosing...') : (isJa ? '原因を再診断' : 'Re-diagnose')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRelayNode('local-api');
                        void loadProxiedWebpage(loadedUrl, 'local-api', engine);
                      }}
                      className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-xs cursor-pointer whitespace-nowrap"
                    >
                      {isJa ? 'Render 隔離中継で再試行' : 'Retry via Render Isolated Relay'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const nextEng: ProxyEngine = engine === 'scramjet' ? 'ultraviolet' : 'scramjet';
                        setEngine(nextEng);
                        void loadProxiedWebpage(loadedUrl, relayNode, nextEng);
                      }}
                      className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white font-semibold text-xs cursor-pointer"
                    >
                      {isJa ? 'エンジン切替して再試行' : 'Switch Engine & Retry'}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('about:start')}
                      className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs cursor-pointer"
                    >
                      {isJa ? 'スタートページへ' : 'Start Page'}
                    </button>
                  </div>

                  <span className="sr-only">{encodedProxyString}</span>
                </div>
              )}
            </div>
          </div>
        )}
          </div>
        </div>
      </div>
    </LayoutGroup>
  );
}

export default BrowserApp;
