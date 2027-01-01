import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { Icon } from '../Icon';
import { useOS } from '../OSContext';
import {
  STORAGE_LIMITS,
  safeSetItem,
  safeSetJson,
  trimArrayByCountAndBytes,
} from '../storageGuard';
import {
  CLOUD_DOMAIN_UPDATED_EVENT,
  scheduleDomainSyncPush,
  type CloudDomainUpdatedDetail,
} from '../cloudSyncDomains';
import {
  requestAIChat,
  loadAIProviderConfig,
  saveAIProviderConfig,
  getAIUsageStats,
  getUsageResetTimeLabel,
  isStrictOpenRouterFreeModel,
  triggerPuterSignIn,
  type AIChatAttachment,
  type AIModelSelectionId,
  type AIThinkLevel,
  type AIProviderConfig,
  type AIStatusEvent,
  type AIUsageStats,
} from '../aiClient';
import {
  AI_ROUTE_TABS,
  evaluateModelThinkCapability,
  evaluateModelVisionCapability,
  fetchRouteModels,
  formatUsdPerMillion,
  getCachedRouteCatalog,
  getDefaultModelForRoute,
  loadSelectedRouteModels,
  saveSelectedRouteModel,
  type AIModelEntry,
  type AIModelRouteKey,
} from '../aiModelCatalog';
import { AIModelPickerPopover } from './AIModelPickerPopover';
import {
  LiquidGlassFilterProvider,
  LiquidGlassSegmentedControl,
} from '../ui/liquidGlass';
import { useWindowMorphDock } from '../WindowMorphDock';
import { globalAudio } from '../globalAudioManager';
import { buildOfficialPlayUrl, type MonochromeTrack } from '../proxyService';
import {
  requestGenerativeUI,
  type GenUIActionEvent,
  type GenUISpec,
} from '../genui/catalog';
import { GlasispectGenUIRenderer } from '../genui/registry';
import { AppId } from '../types';

interface Message {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: number;
  attachments?: Array<{
    id: string;
    kind: 'image' | 'text';
    name: string;
    size: number;
    previewUrl?: string;
  }>;
  genUiSpec?: GenUISpec | null;
  genUiModel?: string;
  sourcePrompt?: string;
  isError?: boolean;
  errorReason?: string;
  isLocalFallback?: boolean;
  routeLabel?: string;
  modelName?: string;
  thinking?: string;
  thinkingMs?: number;
  fallbackNotice?: string;
  requiresPuterLogin?: boolean;
}

interface ConversationThread {
  id: string;
  title: string;
  updatedAt: number;
  messages: Message[];
}

const LEGACY_MESSAGES_KEY = 'glasis_ai_assistant_messages_v2';
const CONVERSATIONS_KEY = 'glasis_ai_conversations_v3';
const ACTIVE_CONVERSATION_KEY = 'glasis_ai_active_conv_v3';
const GENUI_PREF_KEY = 'glasis_ai_genui_enabled_v2';
const ROUTE_PREF_KEY = 'glasis_ai_active_route_v2';
const THINK_PREF_KEY = 'glasis_ai_think_level_v1';

const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_TEXT_BYTES = 200 * 1024; // 200 KB
const MAX_ATTACHMENTS = 4;

const VALID_APP_IDS: ReadonlySet<string> = new Set([
  'browser',
  'settings',
  'explorer',
  'terminal',
  'synth',
  'notepad',
  'calculator',
  'weather',
  'calendar',
  'clock',
  'ai',
  'game',
]);

/**
 * 10 English empty-state greetings (derived from Glasispect UI 2 design spec).
 * Uses profile name dynamically when available and falls back cleanly without a name.
 */
function pickRandomGreeting(profileName?: string): string {
  const cleanName = (profileName || '').trim();
  const suffix = cleanName ? `, ${cleanName}` : '';
  const greetings = [
    `Good evening${suffix}. What shall we build today?`,
    `Welcome back${suffix}. Ready to craft something luminous?`,
    `Hello${suffix}. Which interface are we refining next?`,
    `Good to see you${suffix}. Let's prototype something new.`,
    `Evening${suffix}. What's on your design radar today?`,
    `${cleanName ? `Hi ${cleanName}` : 'Hi there'}. Drop a prompt or sketch to get started.`,
    `Ready when you are${suffix}. What shall we explore?`,
    `Good evening${suffix}. Let's turn ideas into glass.`,
    `Welcome to GlassiumOS AI${suffix}. Where do we begin?`,
    `${cleanName ? `Hey ${cleanName}` : 'Hey there'}. Let's build a cleaner, faster workflow.`,
  ];
  const idx = Math.floor(Math.random() * greetings.length);
  return greetings[idx] || greetings[0];
}

const QUICK_CHIPS_JA = [
  {
    label: 'HTML ポモドーロUI',
    prompt: 'グラスモーフィズム風のインタラクティブなポモドーロタイマーを1つのHTMLコード（```html）で作ってください。',
  },
  {
    label: 'SVG オーロラ風景',
    prompt: '夜空とオーロラと山の風景を美しいSVGコード（```svg）で生成してください。',
  },
  {
    label: 'TypeScript vs Rust',
    prompt: 'TypeScript・Rust・Go の得意分野と選び方をわかりやすく比較してください。',
  },
  {
    label: '2時間集中プラン',
    prompt: '2時間のディープワーク用のタイムラインとチェックリストを提案してください。',
  },
  {
    label: 'アルゴリズム解説',
    prompt: 'ダイクストラ法の仕組みとTypeScriptでの簡潔な実装例を教えてください。',
  },
];

const QUICK_CHIPS_EN = [
  {
    label: 'Live HTML Pomodoro',
    prompt: 'Create a sleek interactive glassmorphism Pomodoro timer in a single fenced ```html code block.',
  },
  {
    label: 'Aurora SVG Art',
    prompt: 'Generate a scenic night sky with aurora and mountains as a fenced ```svg code block.',
  },
  {
    label: 'TypeScript vs Rust',
    prompt: 'Compare TypeScript, Rust, and Go strengths and when to choose each.',
  },
  {
    label: '2h Deep Work Plan',
    prompt: 'Design a 2-hour deep work schedule with a short actionable checklist.',
  },
  {
    label: 'Dijkstra Guide',
    prompt: 'Explain Dijkstra’s algorithm concisely with a clean TypeScript snippet.',
  },
];

function extractHtmlOrSvgBlock(text: string): { kind: 'html' | 'svg'; code: string; srcDoc: string } | null {
  if (!text) return null;
  const htmlMatch = text.match(/```(?:html|htm)\s*\n([\s\S]*?)```/i);
  if (htmlMatch && htmlMatch[1]?.trim()) {
    const code = htmlMatch[1].trim();
    const isFullDoc = /<html[\s>]|<!doctype/i.test(code);
    const srcDoc = isFullDoc
      ? code
      : `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;padding:16px;font-family:system-ui,-apple-system,sans-serif;background:#0b0e15;color:#e0e2ed;min-height:100vh;box-sizing:border-box;}</style></head><body>${code}</body></html>`;
    return { kind: 'html', code, srcDoc };
  }

  const svgFenceMatch = text.match(/```(?:svg|xml)\s*\n([\s\S]*?<svg[\s\S]*?<\/svg>[\s\S]*?)```/i);
  const rawSvgMatch = !svgFenceMatch ? text.match(/(<svg[\s\S]*?<\/svg>)/i) : null;
  const svgCode = (svgFenceMatch?.[1] || rawSvgMatch?.[1] || '').trim();
  if (svgCode) {
    const srcDoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:#0b0e15;overflow:auto;padding:16px;box-sizing:border-box;}svg{max-width:100%;max-height:100%;height:auto;}</style></head><body>${svgCode}</body></html>`;
    return { kind: 'svg', code: svgCode, srcDoc };
  }

  return null;
}

function generateAutoTitle(prompt: string, isJa: boolean): string {
  const cleaned = prompt.replace(/\s+/g, ' ').trim();
  if (!cleaned) return isJa ? '新しいチャット' : 'New Chat';
  return cleaned.length > 34 ? `${cleaned.slice(0, 34)}…` : cleaned;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function createEmptyThread(isJa: boolean): ConversationThread {
  return {
    id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: isJa ? '新しいチャット' : 'New Chat',
    updatedAt: Date.now(),
    messages: [],
  };
}

function loadInitialConversations(isJa: boolean): ConversationThread[] {
  try {
    const raw = localStorage.getItem(CONVERSATIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter(
          (c): c is ConversationThread =>
            Boolean(c && typeof c.id === 'string' && Array.isArray(c.messages))
        );
      }
    }
    // Migrate genuine non-welcome messages from v2 storage (zero mock threads)
    const legacyRaw = localStorage.getItem(LEGACY_MESSAGES_KEY);
    if (legacyRaw) {
      const parsedLegacy = JSON.parse(legacyRaw);
      if (Array.isArray(parsedLegacy)) {
        const realMsgs = parsedLegacy.filter(
          (m): m is Message => Boolean(m && m.id !== 'msg-welcome' && typeof m.text === 'string')
        );
        if (realMsgs.length > 0) {
          const firstUser = realMsgs.find((m) => m.sender === 'user');
          return [
            {
              id: `conv-migrated-${Date.now()}`,
              title: firstUser
                ? generateAutoTitle(firstUser.text, isJa)
                : isJa
                ? '以前のチャット'
                : 'Previous Chat',
              updatedAt: realMsgs[realMsgs.length - 1]?.timestamp || Date.now(),
              messages: realMsgs.slice(-60),
            },
          ];
        }
      }
    }
  } catch {
    // ignore corrupted storage
  }
  return [createEmptyThread(isJa)];
}

function highlightMatchedText(text: string, query: string) {
  const trimmed = query.trim();
  if (!trimmed) return text;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return parts.map((part, i) =>
    part.toLowerCase() === trimmed.toLowerCase() ? (
      <mark
        key={i}
        className="px-1 rounded font-semibold"
        style={{
          background: 'rgba(255, 182, 145, 0.35)',
          color: 'var(--ai-on-surface)',
        }}
      >
        {part}
      </mark>
    ) : (
      part
    )
  );
}

function AIAssistantWorkspace() {
  const {
    playSound,
    language,
    theme,
    uiStyle,
    user,
    openApp,
    setTheme,
    addNotification,
  } = useOS();
  const isJa = language === 'ja';
  const isLight = theme === 'light';

  // Responsive container width via ResizeObserver (adapts cleanly to OS window resizes AND mobile viewports)
  const rootRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1200
  );
  const isCompact = containerWidth < 860;
  const isWidePreview = containerWidth >= 1080;

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width;
      if (typeof w === 'number' && w > 0) setContainerWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const [sidebarOpenDesktop, setSidebarOpenDesktop] = useState(true);
  const [drawerOpenMobile, setDrawerOpenMobile] = useState(false);

  // Conversations persisted to localStorage (real user history only, zero hardcoded mock threads)
  const [conversations, setConversations] = useState<ConversationThread[]>(() =>
    loadInitialConversations(isJa)
  );
  const [activeConvId, setActiveConvId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(ACTIVE_CONVERSATION_KEY);
      if (saved) return saved;
    } catch {
      // ignore
    }
    return '';
  });

  const activeConversation = useMemo(() => {
    return (
      conversations.find((c) => c.id === activeConvId) ||
      conversations[0] ||
      createEmptyThread(isJa)
    );
  }, [activeConvId, conversations, isJa]);

  useEffect(() => {
    if (!conversations.some((c) => c.id === activeConvId) && conversations[0]) {
      setActiveConvId(conversations[0].id);
    }
  }, [activeConvId, conversations]);

  useEffect(() => {
    // Strip large base64 preview images and enforce explicit count & byte caps
    const rawSerializable = conversations
      .slice(0, STORAGE_LIMITS.aiConversationsMaxCount)
      .map((c) => ({
        ...c,
        messages: c.messages.slice(-STORAGE_LIMITS.aiMessagesPerConvMax).map((m) => ({
          ...m,
          attachments: m.attachments?.map((a) => ({
            id: a.id,
            kind: a.kind,
            name: a.name,
            size: a.size,
          })),
        })),
      }));
    const bounded = trimArrayByCountAndBytes(
      rawSerializable,
      STORAGE_LIMITS.aiConversationsMaxCount,
      STORAGE_LIMITS.aiStorageMaxBytes,
      true
    );
    safeSetJson(CONVERSATIONS_KEY, bounded);
    scheduleDomainSyncPush('ai_conversations');
    if (activeConversation?.id) {
      safeSetItem(ACTIVE_CONVERSATION_KEY, activeConversation.id, { silent: true });
    }
  }, [conversations, activeConversation?.id]);

  // Step 8-4: Hydrate merged AI conversations when opt-in cloud sync updates remotely
  useEffect(() => {
    const onDomainUpdated = (e: Event) => {
      const detail = (e as CustomEvent<CloudDomainUpdatedDetail>).detail;
      if (!detail || detail.domainId !== 'ai_conversations') return;
      setConversations(loadInitialConversations(isJa));
    };
    window.addEventListener(CLOUD_DOMAIN_UPDATED_EVENT, onDomainUpdated as EventListener);
    return () => {
      window.removeEventListener(CLOUD_DOMAIN_UPDATED_EVENT, onDomainUpdated as EventListener);
    };
  }, [isJa]);

  // Empty-state random English greeting (re-rolls whenever starting/opening an empty chat)
  const [greeting, setGreeting] = useState<string>(() => pickRandomGreeting(user?.name));
  useEffect(() => {
    if (activeConversation.messages.length === 0) {
      setGreeting(pickRandomGreeting(user?.name));
    }
  }, [activeConversation.id, activeConversation.messages.length, user?.name]);

  // Mode: Chat vs GenUI (persisted, defaults to Chat/OFF; GenUI failure auto-falls back to standard chat)
  const [genUiEnabled, setGenUiEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(GENUI_PREF_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const [providerCfg, setProviderCfg] = useState<AIProviderConfig>(() => loadAIProviderConfig());
  const [activeRoute, setActiveRoute] = useState<AIModelRouteKey>(() => {
    try {
      const saved = localStorage.getItem(ROUTE_PREF_KEY) as AIModelRouteKey | null;
      if (saved && AI_ROUTE_TABS.some((t) => t.key === saved)) return saved;
    } catch {
      // ignore
    }
    return 'auto';
  });

  const [routeModels, setRouteModels] = useState<Partial<Record<AIModelRouteKey, string>>>(() =>
    loadSelectedRouteModels()
  );
  const [selectedModelMeta, setSelectedModelMeta] = useState<AIModelEntry | undefined>(() => {
    const cached = getCachedRouteCatalog(activeRoute);
    const id = loadSelectedRouteModels()[activeRoute] || '';
    return cached?.models.find((m) => m.id === id);
  });
  const [modelResetNotice, setModelResetNotice] = useState<string | null>(null);

  const [thinkLevel, setThinkLevel] = useState<AIThinkLevel>(() => {
    try {
      const saved = localStorage.getItem(THINK_PREF_KEY) as AIThinkLevel | null;
      if (saved && ['off', 'low', 'medium', 'high'].includes(saved)) return saved;
    } catch {
      // ignore
    }
    return 'off';
  });

  const [usageStats, setUsageStats] = useState<AIUsageStats>(() => getAIUsageStats());
  const [input, setInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchBar, setShowSearchBar] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [streamingThinking, setStreamingThinking] = useState('');
  const [statusEvent, setStatusEvent] = useState<AIStatusEvent | null>(null);
  const [puterLoginPrompt, setPuterLoginPrompt] = useState(false);
  const [puterSigningIn, setPuterSigningIn] = useState(false);
  const [jsonOpenIds, setJsonOpenIds] = useState<Record<string, boolean>>({});
  const [activeTrackKey, setActiveTrackKey] = useState<string | null>(null);

  // Real user file/image attachments (ZERO initial sample chips!)
  const [attachments, setAttachments] = useState<AIChatAttachment[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isComposingRef = useRef(false);

  // Right split / overlay HTML & SVG live preview pane (sandbox="allow-scripts" ONLY, NEVER allow-same-origin)
  const [previewPanel, setPreviewPanel] = useState<{
    messageId: string;
    kind: 'html' | 'svg';
    code: string;
    srcDoc: string;
    tab: 'preview' | 'code';
    reloadNonce: number;
  } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const activeMessagesRef = useRef<Message[]>(activeConversation.messages);
  activeMessagesRef.current = activeConversation.messages;

  useEffect(() => {
    const onCfgChange = () => setProviderCfg(loadAIProviderConfig());
    const onUsageChange = () => setUsageStats(getAIUsageStats());
    const onRouteModelsChange = () => setRouteModels(loadSelectedRouteModels());
    window.addEventListener('glassium-ai-config-changed', onCfgChange);
    window.addEventListener('glassium-ai-usage-changed', onUsageChange);
    window.addEventListener('glassium-ai-route-models-changed', onRouteModelsChange);
    return () => {
      window.removeEventListener('glassium-ai-config-changed', onCfgChange);
      window.removeEventListener('glassium-ai-usage-changed', onUsageChange);
      window.removeEventListener('glassium-ai-route-models-changed', onRouteModelsChange);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(GENUI_PREF_KEY, String(genUiEnabled));
    } catch {
      // ignore
    }
  }, [genUiEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(ROUTE_PREF_KEY, activeRoute);
    } catch {
      // ignore
    }
  }, [activeRoute]);

  useEffect(() => {
    try {
      localStorage.setItem(THINK_PREF_KEY, thinkLevel);
    } catch {
      // ignore
    }
  }, [thinkLevel]);

  useEffect(() => {
    const unsub = globalAudio.subscribe((st) => {
      if (st.track?.title) {
        setActiveTrackKey(`${st.track.title}::${st.track.artist}`.toLowerCase());
      } else {
        setActiveTrackKey(null);
      }
    });
    return () => unsub();
  }, []);

  // Auto-resize multiline textarea up to 160px
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(160, Math.max(38, ta.scrollHeight))}px`;
  }, [input]);

  useEffect(() => {
    if (!searchQuery.trim()) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeConversation.messages, isThinking, streamingText, searchQuery]);

  const activeModelId = useMemo(() => {
    if (activeRoute === 'auto') return '';
    return routeModels[activeRoute] ?? getDefaultModelForRoute(activeRoute, providerCfg);
  }, [activeRoute, providerCfg, routeModels]);

  // Hydrate selectedModelMeta from live/cached catalog on mount or model change so
  // Think Level support, Vision support, and pricing warnings stay accurate across reloads.
  useEffect(() => {
    if (activeRoute === 'auto') {
      setSelectedModelMeta(undefined);
      return;
    }
    const cached = getCachedRouteCatalog(activeRoute);
    const cachedHit = cached?.models.find((m) => m.id === activeModelId);
    if (cachedHit) {
      setSelectedModelMeta(cachedHit);
      return;
    }
    const tabMeta = AI_ROUTE_TABS.find((t) => t.key === activeRoute);
    if (!tabMeta?.supportsDynamicList) return;
    let mounted = true;
    void fetchRouteModels(activeRoute, { forceRefresh: false }).then((res) => {
      if (!mounted) return;
      const hit = res.models.find((m) => m.id === activeModelId);
      if (hit) setSelectedModelMeta(hit);
    });
    return () => {
      mounted = false;
    };
  }, [activeModelId, activeRoute]);

  const hasOpenRouterByokKey = Boolean(providerCfg.openrouterKey.trim());
  const isPaidOpenRouterActive =
    activeRoute === 'openrouter-free' &&
    Boolean(activeModelId) &&
    !isStrictOpenRouterFreeModel(activeModelId);
  const isPaidOpenRouterBlockedBySharedKey = isPaidOpenRouterActive && !hasOpenRouterByokKey;

  const thinkCapability = useMemo(
    () => evaluateModelThinkCapability(activeRoute, activeModelId, selectedModelMeta, providerCfg),
    [activeModelId, activeRoute, providerCfg, selectedModelMeta]
  );

  const visionCapability = useMemo(
    () => evaluateModelVisionCapability(activeRoute, activeModelId, selectedModelMeta, providerCfg),
    [activeModelId, activeRoute, providerCfg, selectedModelMeta]
  );

  const hasImageAttachment = useMemo(
    () => attachments.some((a) => a.kind === 'image'),
    [attachments]
  );
  const blockedByVision = hasImageAttachment && !visionCapability.supported;

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeConversation.messages;
    return activeConversation.messages.filter((m) => m.text.toLowerCase().includes(q));
  }, [activeConversation.messages, searchQuery]);

  const updateConversationMessages = useCallback(
    (convId: string, updater: (prev: Message[]) => Message[], newTitleIfEmpty?: string) => {
      setConversations((prev) => {
        const updated = prev.map((c) => {
          if (c.id !== convId) return c;
          const nextMsgs = updater(c.messages);
          const shouldTitle =
            newTitleIfEmpty &&
            c.messages.length === 0 &&
            (c.title === '新しいチャット' || c.title === 'New Chat');
          return {
            ...c,
            title: shouldTitle ? newTitleIfEmpty : c.title,
            updatedAt: Date.now(),
            messages: nextMsgs,
          };
        });
        return updated.sort((a, b) => b.updatedAt - a.updatedAt);
      });
    },
    []
  );

  const handleNewChat = useCallback(() => {
    playSound('click');
    const existingEmpty = conversations.find((c) => c.messages.length === 0);
    if (existingEmpty) {
      setActiveConvId(existingEmpty.id);
      setGreeting(pickRandomGreeting(user?.name));
      setPreviewPanel(null);
      setDrawerOpenMobile(false);
      textareaRef.current?.focus();
      return;
    }
    const fresh = createEmptyThread(isJa);
    setConversations((prev) => [fresh, ...prev]);
    setActiveConvId(fresh.id);
    setGreeting(pickRandomGreeting(user?.name));
    setPreviewPanel(null);
    setPuterLoginPrompt(false);
    setDrawerOpenMobile(false);
    textareaRef.current?.focus();
  }, [conversations, isJa, playSound, user?.name]);

  const handleDeleteConversation = useCallback(
    (convId: string, e: React.MouseEvent) => {
      e.stopPropagation();
      playSound('click');
      setConversations((prev) => {
        const remaining = prev.filter((c) => c.id !== convId);
        if (remaining.length === 0) {
          const fresh = createEmptyThread(isJa);
          setActiveConvId(fresh.id);
          return [fresh];
        }
        if (convId === activeConvId) {
          setActiveConvId(remaining[0].id);
        }
        return remaining;
      });
    },
    [activeConvId, isJa, playSound]
  );

  const handleSelectRouteModel = useCallback(
    (routeKey: AIModelRouteKey, modelId: string, meta?: AIModelEntry) => {
      playSound('click');
      setActiveRoute(routeKey);
      if (routeKey !== 'auto') {
        saveSelectedRouteModel(routeKey, modelId);
        setRouteModels(loadSelectedRouteModels());
      }
      setSelectedModelMeta(meta);
      setModelResetNotice(null);
    },
    [playSound]
  );

  const handleChipClick = useCallback(
    (prompt: string) => {
      playSound('click');
      // Confirmed decision: insert prompt into input box for editing before sending
      setInput(prompt);
      window.requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
    },
    [playSound]
  );

  const handleFilePick = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (files.length === 0) return;

      setAttachmentError(null);
      const nextAdded: AIChatAttachment[] = [];

      for (const file of files) {
        if (attachments.length + nextAdded.length >= MAX_ATTACHMENTS) {
          setAttachmentError(
            isJa
              ? `添付できるファイルは最大 ${MAX_ATTACHMENTS} 件までです。`
              : `You can attach up to ${MAX_ATTACHMENTS} files at once.`
          );
          break;
        }

        const isImage = file.type.startsWith('image/');
        if (isImage) {
          if (file.size > MAX_IMAGE_BYTES) {
            setAttachmentError(
              isJa
                ? `「${file.name}」はサイズ上限（${formatBytes(MAX_IMAGE_BYTES)}）を超えています（${formatBytes(file.size)}）。`
                : `"${file.name}" exceeds the ${formatBytes(MAX_IMAGE_BYTES)} image size limit (${formatBytes(file.size)}).`
            );
            continue;
          }
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Read failed'));
            reader.readAsDataURL(file);
          }).catch(() => '');
          if (dataUrl) {
            nextAdded.push({
              id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              kind: 'image',
              name: file.name,
              mimeType: file.type || 'image/png',
              size: file.size,
              dataUrl,
            });
          }
        } else {
          if (file.size > MAX_TEXT_BYTES) {
            setAttachmentError(
              isJa
                ? `「${file.name}」はテキスト添付の上限（${formatBytes(MAX_TEXT_BYTES)}）を超えています（${formatBytes(file.size)}）。`
                : `"${file.name}" exceeds the ${formatBytes(MAX_TEXT_BYTES)} text file limit (${formatBytes(file.size)}).`
            );
            continue;
          }
          const textContent = await file.text().catch(() => '');
          if (textContent) {
            nextAdded.push({
              id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              kind: 'text',
              name: file.name,
              mimeType: file.type || 'text/plain',
              size: file.size,
              textContent: textContent.slice(0, 24000),
            });
          } else {
            setAttachmentError(
              isJa
                ? `「${file.name}」を読み込めませんでした。画像またはテキストファイルを選択してください。`
                : `Could not read "${file.name}". Please choose an image or text file.`
            );
          }
        }
      }

      if (nextAdded.length > 0) {
        setAttachments((prev) => [...prev, ...nextAdded]);
      }
    },
    [attachments.length, isJa]
  );

  const dismissPrivacyNotice = () => {
    const next = { ...providerCfg, privacyNoticeDismissed: true };
    setProviderCfg(next);
    saveAIProviderConfig(next);
  };

  const handlePuterSignInClick = async () => {
    setPuterSigningIn(true);
    const ok = await triggerPuterSignIn();
    setPuterSigningIn(false);
    if (ok) {
      setPuterLoginPrompt(false);
      addNotification({
        title: 'Puter.js',
        message: isJa ? 'Puter アカウントにログインしました。再度送信できます。' : 'Signed in to Puter. You can resend now.',
      });
    } else {
      addNotification({
        title: 'Puter.js',
        message: isJa ? 'Puter ログインが完了しませんでした。' : 'Puter sign-in did not complete.',
      });
    }
  };

  const handleSend = useCallback(
    async (customPrompt?: string) => {
      const textToSend = (customPrompt ?? input).trim();
      const currentAttachments = customPrompt ? [] : attachments;
      if ((!textToSend && currentAttachments.length === 0) || isThinking) return;

      // Never pretend to send images to a non-vision model
      if (!customPrompt && currentAttachments.some((a) => a.kind === 'image') && !visionCapability.supported) {
        setAttachmentError(isJa ? visionCapability.reasonJa : visionCapability.reasonEn);
        return;
      }

      const submittedFromInput = customPrompt === undefined;
      const targetConvId = activeConversation.id;

      playSound('click');
      const displayPrompt =
        textToSend ||
        (isJa ? '添付ファイルを確認して回答してください。' : 'Please review the attached file(s).');

      const userMsg: Message = {
        id: `msg-${Date.now()}`,
        sender: 'user',
        text: displayPrompt,
        timestamp: Date.now(),
        attachments:
          currentAttachments.length > 0
            ? currentAttachments.map((a) => ({
                id: a.id,
                kind: a.kind,
                name: a.name,
                size: a.size,
                previewUrl: a.kind === 'image' ? a.dataUrl : undefined,
              }))
            : undefined,
      };

      const priorHistory = activeMessagesRef.current
        .filter((m) => !m.isError && m.text.trim().length > 0)
        .slice(-16)
        .map((m) => ({
          role: m.sender === 'assistant' ? 'assistant' : 'user',
          content: m.text,
        }));

      const autoTitle = generateAutoTitle(displayPrompt, isJa);
      updateConversationMessages(targetConvId, (prev) => [...prev, userMsg], autoTitle);

      if (submittedFromInput) {
        setInput('');
        setAttachments([]);
        setAttachmentError(null);
      }
      setIsThinking(true);
      setStreamingText('');
      setStreamingThinking('');
      setStatusEvent(null);
      setPuterLoginPrompt(false);

      let genUiFallbackNote: string | undefined;

      try {
        if (genUiEnabled) {
          setStatusEvent({
            tierId: 'backend-gemini',
            label: 'GenUI',
            detail: isJa ? 'json-render UI を生成中...' : 'Synthesizing json-render UI...',
          });
          try {
            const isMusicRequest = /曲|音楽|BGM|プレイリスト|選曲|song|music|playlist|track/i.test(
              displayPrompt
            );
            const data = await requestGenerativeUI({
              prompt: displayPrompt,
              mode: isMusicRequest ? 'music' : 'assistant',
              language: isJa ? 'ja' : 'en',
              context: `UIStyle=${uiStyle}; Theme=${theme}`,
            });

            const assistantMsg: Message = {
              id: `msg-${Date.now() + 1}`,
              sender: 'assistant',
              text:
                data.summary ||
                (isJa ? 'インタラクティブUIを生成しました。' : 'Interactive UI generated.'),
              timestamp: Date.now(),
              genUiSpec: data.spec,
              genUiModel: data.model,
              routeLabel: 'GenUI',
              modelName: data.model || undefined,
              sourcePrompt: displayPrompt,
            };
            updateConversationMessages(targetConvId, (prev) => [...prev, assistantMsg]);
            return;
          } catch {
            genUiFallbackNote = isJa
              ? 'GenUI バックエンドが未設定または応答不可のため、通常AIフォールバック経路で応答しました。'
              : 'GenUI backend unavailable; answered via standard AI fallback chain.';
          }
        }

        const effectiveThinkLevel: AIThinkLevel = thinkCapability.supported ? thinkLevel : 'off';
        const routeTab = AI_ROUTE_TABS.find((t) => t.key === activeRoute);
        const selectionId: AIModelSelectionId = routeTab?.selectionId || 'auto';

        const data = await requestAIChat({
          message: displayPrompt,
          history: priorHistory,
          selection: selectionId,
          modelId: activeRoute === 'auto' ? undefined : activeModelId || undefined,
          attachments: currentAttachments.length > 0 ? currentAttachments : undefined,
          thinkLevel: effectiveThinkLevel,
          systemContext: { language: isJa ? 'ja' : 'en', uiStyle, theme },
          onChunk: (_delta, acc) => setStreamingText(acc),
          onThinkingChunk: (_delta, acc) => setStreamingThinking(acc),
          onStatus: (ev) => {
            setStatusEvent(ev);
            if (ev.requiresPuterLogin) {
              setPuterLoginPrompt(true);
            }
          },
        });

        if (data.requiresPuterLogin) {
          setPuterLoginPrompt(true);
        }

        const replyText = data.reply?.trim();
        if (!replyText) {
          throw new Error(isJa ? 'AI から空の応答が返りました。' : 'AI returned an empty response.');
        }

        const assistantId = `msg-${Date.now() + 1}`;
        const isLocal = Boolean(data.isLocalFallback || data.routeId === 'local');
        const assistantMsg: Message = {
          id: assistantId,
          sender: 'assistant',
          text: replyText,
          timestamp: Date.now(),
          isLocalFallback: isLocal,
          routeLabel: isLocal ? 'ローカル' : data.routeLabel || undefined,
          modelName: isLocal ? undefined : data.model?.trim() || undefined,
          thinking: data.thinking,
          thinkingMs: data.thinkingMs,
          fallbackNotice: genUiFallbackNote || data.fallbackNotice,
          requiresPuterLogin: data.requiresPuterLogin,
          sourcePrompt: displayPrompt,
        };
        updateConversationMessages(targetConvId, (prev) => [...prev, assistantMsg]);
        setUsageStats(getAIUsageStats());

        // Finalized HTML/SVG block -> open sandboxed live preview cleanly (never during partial streaming)
        const previewBlock = extractHtmlOrSvgBlock(replyText);
        if (previewBlock && isWidePreview) {
          setPreviewPanel({
            messageId: assistantId,
            kind: previewBlock.kind,
            code: previewBlock.code,
            srcDoc: previewBlock.srcDoc,
            tab: 'preview',
            reloadNonce: 0,
          });
        }
      } catch (err) {
        const errWithMeta = err as Error & { requiresPuterLogin?: boolean };
        if (errWithMeta?.requiresPuterLogin) {
          setPuterLoginPrompt(true);
        }
        // Preserve submitted text & attachments on error so the user can edit or retry
        if (submittedFromInput) {
          setInput((current) => (current.trim() ? current : textToSend));
          if (currentAttachments.length > 0) {
            setAttachments(currentAttachments);
          }
        }
        const rawReason =
          err instanceof Error && err.message.trim()
            ? err.message.trim()
            : isJa
            ? '利用可能な AI 経路から応答を取得できませんでした。'
            : 'Unable to reach an available AI route.';
        const formattedReason =
          activeRoute !== 'auto'
            ? isJa
              ? `手動選択した経路（${activeRoute}${activeModelId ? ` · ${activeModelId}` : ''}）で失敗（自動フォールバック無効）: ${rawReason}`
              : `Manual route (${activeRoute}${activeModelId ? ` · ${activeModelId}` : ''}) failed (auto-fallback disabled): ${rawReason}`
            : rawReason;
        updateConversationMessages(targetConvId, (prev) => [
          ...prev,
          {
            id: `msg-${Date.now() + 1}`,
            sender: 'assistant',
            text: isJa ? '応答できませんでした' : 'Could not generate a response',
            errorReason: formattedReason,
            sourcePrompt: displayPrompt,
            timestamp: Date.now(),
            isError: true,
            requiresPuterLogin: Boolean(errWithMeta?.requiresPuterLogin),
          },
        ]);
      } finally {
        setIsThinking(false);
        setStreamingText('');
        setStreamingThinking('');
        setStatusEvent(null);
      }
    },
    [
      activeConversation.id,
      activeModelId,
      activeRoute,
      attachments,
      genUiEnabled,
      input,
      isJa,
      isThinking,
      isWidePreview,
      playSound,
      theme,
      thinkCapability.supported,
      thinkLevel,
      uiStyle,
      updateConversationMessages,
      visionCapability.reasonEn,
      visionCapability.reasonJa,
      visionCapability.supported,
    ]
  );

  const handleGenUiAction = useCallback(
    (ev: GenUIActionEvent) => {
      playSound('click');
      if (ev.actionType === 'open_app') {
        const target = ev.payload.trim().toLowerCase();
        if (VALID_APP_IDS.has(target)) {
          openApp(target as AppId);
        }
        return;
      }
      if (ev.actionType === 'set_theme') {
        if (ev.payload === 'light' || ev.payload === 'dark') {
          setTheme(ev.payload);
        }
        return;
      }
      if (ev.actionType === 'copy_text') {
        navigator.clipboard?.writeText(ev.payload).catch(() => {});
        addNotification({
          title: 'AI Assistant',
          message: isJa ? 'コピーしました' : 'Copied to clipboard',
          icon: 'Copy',
        });
        return;
      }
      if (ev.actionType === 'run_prompt') {
        void handleSend(ev.payload);
        return;
      }
      if (ev.actionType === 'play_track') {
        const title = ev.payload.trim();
        const artist = (ev.secondaryPayload || '').trim() || 'Official Artist';
        if (!title) return;
        const trackId = `genui-ai-${encodeURIComponent(`${title}-${artist}`).slice(0, 48)}`;
        const track: MonochromeTrack = {
          id: trackId,
          title,
          artist,
          album: ev.album || 'Official Release',
          coverGradient: 'linear-gradient(135deg, #005ab3, #0073e0)',
          coverAccent: '#0073e0',
          duration: ev.durationSec || 215,
          format: 'Tidal Proxy Official Stream',
          bitrate: '320 kbps HIGH · Official',
          genre: 'Official',
          year: new Date().getFullYear(),
          lyrics: [],
          isFullLengthStream: true,
          isPreview: false,
          audioUrl: buildOfficialPlayUrl({
            id: trackId,
            title,
            artist,
            duration: ev.durationSec || 215,
          }),
        };
        void globalAudio.playTrack(track, 0);
        addNotification({
          title: 'Glassium Groove · Tidal Proxy',
          message: isJa
            ? `公式音源を再生: ${title} — ${artist}`
            : `Playing official track: ${title} — ${artist}`,
          icon: 'Music',
          appId: 'synth',
        });
      }
    },
    [addNotification, handleSend, isJa, openApp, playSound, setTheme]
  );

  const formatTime = (ts: number) => {
    try {
      return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    } catch {
      return '';
    }
  };

  const quickChips = isJa ? QUICK_CHIPS_JA : QUICK_CHIPS_EN;

  useWindowMorphDock({
    subtitle: isThinking
      ? statusEvent?.detail || (isJa ? '生成中...' : 'Generating...')
      : genUiEnabled
      ? 'GenUI + Fallback'
      : activeRoute === 'auto'
      ? isJa
        ? '自動フォールバック'
        : 'Auto Fallback'
      : `${activeRoute}${activeModelId ? ` · ${activeModelId}` : ''}`,
    pillQuickActions: [
      { id: 'ai-q-new', label: isJa ? '新規チャット' : 'New Chat', icon: 'Plus', onClick: handleNewChat },
    ],
    items: [
      { id: 'ai-new', label: isJa ? '新規チャット' : 'New Chat', icon: 'Plus', onClick: handleNewChat },
      ...quickChips.map((chip, idx) => ({
        id: `ai-chip-${idx}`,
        label: chip.label,
        icon: 'Sparkles',
        onClick: () => handleChipClick(chip.prompt),
      })),
    ],
  });

  const modeOptions = useMemo(
    () => [
      { value: 'chat' as const, label: isJa ? 'チャット' : 'Chat', icon: 'MessageSquare' as const },
      { value: 'genui' as const, label: 'GenUI', icon: 'Sparkles' as const },
    ],
    [isJa]
  );

  const thinkOptions = useMemo(
    () => [
      { value: 'off' as const, label: 'Off' },
      { value: 'low' as const, label: 'Low' },
      { value: 'medium' as const, label: 'Med' },
      { value: 'high' as const, label: 'High' },
    ],
    []
  );

  const previewTabOptions = useMemo(
    () => [
      { value: 'preview' as const, label: isJa ? 'プレビュー' : 'Preview', icon: 'Eye' as const },
      { value: 'code' as const, label: isJa ? 'コード' : 'Code', icon: 'Code2' as const },
    ],
    [isJa]
  );

  const renderSidebarBody = () => (
    <div className="h-full flex flex-col min-h-0 p-3.5 gap-3">
      {/* Brand Header */}
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 shadow-sm"
            style={{
              background: 'var(--ai-user-bubble-bg)',
              color: 'var(--ai-user-bubble-text)',
            }}
          >
            <Icon name="Sparkles" size={17} />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold leading-tight truncate ai-font-display">
              GlassiumOS AI
            </div>
            <div
              className="text-[10.5px] ai-font-mono truncate"
              style={{ color: 'var(--ai-on-surface-variant)' }}
            >
              Glasispect UI 2
            </div>
          </div>
        </div>
        {isCompact && (
          <button
            type="button"
            onClick={() => setDrawerOpenMobile(false)}
            aria-label={isJa ? 'サイドバーを閉じる' : 'Close sidebar'}
            className="p-2 rounded-xl cursor-pointer"
            style={{ background: 'var(--ai-surface-high)' }}
          >
            <Icon name="X" size={15} />
          </button>
        )}
      </div>

      {/* New Chat Sapphire Pill */}
      <button
        type="button"
        onClick={handleNewChat}
        className="w-full py-2.5 px-4 rounded-full font-semibold text-xs flex items-center justify-center gap-2 shadow-sm transition hover:brightness-110 cursor-pointer shrink-0 whitespace-nowrap"
        style={{
          background: 'var(--ai-user-bubble-bg)',
          color: 'var(--ai-user-bubble-text)',
        }}
      >
        <Icon name="Plus" size={15} />
        <span>{isJa ? '新規チャット' : 'New Chat'}</span>
      </button>

      {/* Persisted Conversation History List (Real conversations only) */}
      <div className="flex-1 min-h-0 flex flex-col gap-1.5">
        <div
          className="px-1.5 text-[10.5px] font-semibold uppercase tracking-wider flex items-center justify-between"
          style={{ color: 'var(--ai-on-surface-variant)' }}
        >
          <span>{isJa ? '会話履歴' : 'Conversations'}</span>
          <span className="ai-font-mono">{conversations.length}</span>
        </div>

        <div className="flex-1 overflow-y-auto space-y-1 pr-0.5">
          {conversations.map((conv) => {
            const isCurrent = conv.id === activeConversation.id;
            return (
              <div
                key={conv.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  playSound('click');
                  setActiveConvId(conv.id);
                  setPreviewPanel(null);
                  setDrawerOpenMobile(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveConvId(conv.id);
                    setPreviewPanel(null);
                    setDrawerOpenMobile(false);
                  }
                }}
                className="group flex items-center justify-between gap-2 px-3 py-2 rounded-2xl text-xs transition cursor-pointer border"
                style={{
                  background: isCurrent ? 'var(--ai-surface-highest)' : 'transparent',
                  borderColor: isCurrent ? 'var(--ai-outline-variant)' : 'transparent',
                  color: 'var(--ai-on-surface)',
                }}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Icon
                    name="MessageSquare"
                    size={13}
                    className="shrink-0 opacity-70"
                    style={{ color: isCurrent ? 'var(--ai-primary)' : undefined }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{conv.title}</div>
                    <div
                      className="text-[10px] ai-font-mono truncate"
                      style={{ color: 'var(--ai-on-surface-variant)' }}
                    >
                      {conv.messages.length > 0
                        ? `${conv.messages.length} msgs · ${formatTime(conv.updatedAt)}`
                        : isJa
                        ? '空のチャット'
                        : 'Empty'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => handleDeleteConversation(conv.id, e)}
                  aria-label={isJa ? 'この会話を削除' : 'Delete conversation'}
                  title={isJa ? '削除' : 'Delete'}
                  className="p-1.5 rounded-lg opacity-50 group-hover:opacity-100 hover:bg-rose-500/20 hover:text-rose-400 transition cursor-pointer shrink-0"
                >
                  <Icon name="Trash2" size={12} />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Real-Data Usage Card (Device-counted metrics ONLY — zero fake quotas or "8 / 50") */}
      <div
        className="rounded-2xl p-3 border space-y-2 shrink-0"
        style={{
          background: 'var(--ai-surface-low)',
          borderColor: 'var(--ai-outline-variant)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold">
            <Icon name="Activity" size={13} style={{ color: 'var(--ai-primary)' }} />
            <span className="whitespace-nowrap">{isJa ? '本日の利用状況' : 'Today’s Usage'}</span>
          </div>
          <span
            className="text-[10px] ai-font-mono truncate"
            style={{ color: 'var(--ai-on-surface-variant)' }}
          >
            {isJa ? '端末実測' : 'Device'}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5 text-center">
          <div
            className="rounded-xl py-1.5 px-1"
            style={{ background: 'var(--ai-surface-container)' }}
          >
            <div className="text-xs font-bold tabular-nums">{usageStats.requestsToday}</div>
            <div className="text-[9.5px]" style={{ color: 'var(--ai-on-surface-variant)' }}>
              {isJa ? '送信' : 'Reqs'}
            </div>
          </div>
          <div
            className="rounded-xl py-1.5 px-1"
            style={{ background: 'var(--ai-surface-container)' }}
          >
            <div className="text-xs font-bold tabular-nums">
              {usageStats.charsToday >= 1000
                ? `${(usageStats.charsToday / 1000).toFixed(1)}k`
                : usageStats.charsToday}
            </div>
            <div className="text-[9.5px]" style={{ color: 'var(--ai-on-surface-variant)' }}>
              {isJa ? '文字' : 'Chars'}
            </div>
          </div>
          <div
            className="rounded-xl py-1.5 px-1"
            style={{ background: 'var(--ai-surface-container)' }}
          >
            <div className="text-xs font-bold tabular-nums">{usageStats.imagesToday}</div>
            <div className="text-[9.5px]" style={{ color: 'var(--ai-on-surface-variant)' }}>
              {isJa ? '画像' : 'Imgs'}
            </div>
          </div>
        </div>

        <div
          className="text-[10px] space-y-0.5 leading-snug"
          style={{ color: 'var(--ai-on-surface-variant)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="shrink-0">{isJa ? '直近経路' : 'Last route'}</span>
            <span className="ai-font-mono truncate text-right" style={{ color: 'var(--ai-on-surface)' }}>
              {usageStats.lastRouteLabel
                ? `${usageStats.lastRouteLabel}${usageStats.lastModel ? ` · ${usageStats.lastModel}` : ''}`
                : '—'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="shrink-0">{isJa ? 'リセット' : 'Resets'}</span>
            <span className="ai-font-mono truncate text-right">
              {getUsageResetTimeLabel(isJa)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div
      ref={rootRef}
      className="h-full w-full flex min-h-0 overflow-hidden relative select-none ai-liquid-backdrop"
    >
      {/* Desktop Docked Liquid Glass Sidebar */}
      {!isCompact && sidebarOpenDesktop && (
        <aside className="w-[272px] shrink-0 p-2.5 pr-0 h-full flex flex-col min-h-0 z-20">
          <div className="h-full w-full rounded-[24px] ai-glass-pane overflow-hidden">
            {renderSidebarBody()}
          </div>
        </aside>
      )}

      {/* Mobile / Narrow Window Slide-over Drawer + Backdrop */}
      {isCompact && drawerOpenMobile && (
        <div className="absolute inset-0 z-50 flex">
          <div
            className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
            onClick={() => setDrawerOpenMobile(false)}
          />
          <aside className="relative z-10 w-[min(288px,84%)] h-full p-2.5 flex flex-col min-h-0">
            <div className="h-full w-full rounded-[24px] ai-glass-float overflow-hidden">
              {renderSidebarBody()}
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area (Header + Split Chat / Live Preview + Floating Input Bar) */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 relative">
        {/* Top Floating Glass Header Bar */}
        <header className="px-2.5 pt-2.5 pb-1.5 shrink-0 z-30">
          <div className="rounded-[20px] ai-glass-pane px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            {/* Left: Sidebar Toggle / Mobile Hamburger + Concrete Model Picker */}
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => {
                  playSound('click');
                  if (isCompact) setDrawerOpenMobile(true);
                  else setSidebarOpenDesktop((v) => !v);
                }}
                aria-label={isJa ? 'サイドバー切替' : 'Toggle sidebar'}
                title={isJa ? 'サイドバー切替' : 'Toggle sidebar'}
                className="p-2 rounded-xl border transition cursor-pointer shrink-0"
                style={{
                  background: 'var(--ai-surface-container)',
                  borderColor: 'var(--ai-outline-variant)',
                }}
              >
                <Icon name={isCompact ? 'Menu' : 'PanelLeft'} size={15} />
              </button>

              <AIModelPickerPopover
                isJa={isJa}
                activeRoute={activeRoute}
                selectedModelId={activeModelId}
                selectedModelMeta={selectedModelMeta}
                hasOpenRouterByokKey={hasOpenRouterByokKey}
                onSelect={handleSelectRouteModel}
                onResetNotice={(msg) => setModelResetNotice(msg)}
                onOpenSettings={() => openApp('settings')}
              />
            </div>

            {/* Right: Mode Segmented Control (Liquid Glass) + Think Level (Liquid Glass) + Utilities */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {/* Mode Switcher: Chat ⇄ GenUI (Liquid Glass Controls Step 3) */}
              <LiquidGlassSegmentedControl
                roleType="radiogroup"
                ariaLabel={isJa ? '応答モード切替' : 'Response Mode'}
                options={modeOptions}
                value={genUiEnabled ? 'genui' : 'chat'}
                onChange={(nextMode) => {
                  playSound('click');
                  setGenUiEnabled(nextMode === 'genui');
                }}
                size="sm"
              />

              {/* Think Level Switcher: Off / Low / Med / High (Liquid Glass Controls Step 4, model-level gated) */}
              <div className="flex items-center gap-1.5">
                <span
                  className="hidden sm:inline text-[10.5px] ai-font-mono font-semibold whitespace-nowrap"
                  style={{ color: 'var(--ai-on-surface-variant)' }}
                >
                  Think
                </span>
                <LiquidGlassSegmentedControl
                  roleType="radiogroup"
                  ariaLabel="Think Level"
                  options={thinkOptions}
                  value={thinkCapability.supported ? thinkLevel : 'off'}
                  disabled={!thinkCapability.supported}
                  disabledReason={isJa ? thinkCapability.reasonJa : thinkCapability.reasonEn}
                  onChange={(nextLevel) => {
                    playSound('click');
                    setThinkLevel(nextLevel);
                  }}
                  size="sm"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  playSound('click');
                  setShowSearchBar((v) => !v);
                }}
                aria-label={isJa ? '会話内を検索' : 'Search conversation'}
                title={isJa ? '会話内を検索' : 'Search conversation'}
                className="p-2 rounded-xl border transition cursor-pointer shrink-0"
                style={{
                  background: showSearchBar ? 'var(--ai-primary)' : 'var(--ai-surface-container)',
                  color: showSearchBar ? 'var(--ai-on-primary)' : 'var(--ai-on-surface)',
                  borderColor: 'var(--ai-outline-variant)',
                }}
              >
                <Icon name="Search" size={14} />
              </button>

              <button
                type="button"
                onClick={() => openApp('settings')}
                aria-label={isJa ? 'AI設定を開く' : 'Open AI Settings'}
                title={isJa ? 'AI 経路・APIキー設定' : 'AI Route & Key Settings'}
                className="p-2 rounded-xl border transition cursor-pointer shrink-0"
                style={{
                  background: 'var(--ai-surface-container)',
                  borderColor: 'var(--ai-outline-variant)',
                }}
              >
                <Icon name="Sliders" size={14} />
              </button>
            </div>
          </div>
        </header>

        {/* Vanished-Model Reset Notice */}
        {modelResetNotice && (
          <div className="px-3 pb-1.5 shrink-0">
            <div
              className="rounded-2xl border px-3.5 py-2 text-xs flex items-center justify-between gap-2"
              style={{
                background: 'var(--ai-surface-container)',
                borderColor: 'var(--ai-primary)',
                color: 'var(--ai-on-surface)',
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Icon name="Info" size={14} style={{ color: 'var(--ai-primary)' }} className="shrink-0" />
                <span className="leading-snug">{modelResetNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setModelResetNotice(null)}
                className="p-1 rounded-lg opacity-75 hover:opacity-100 cursor-pointer shrink-0"
              >
                <Icon name="X" size={13} />
              </button>
            </div>
          </div>
        )}

        {/* OpenRouter BYOK Paid Billing Warning OR Shared-Key :free Guard Banner */}
        {isPaidOpenRouterActive && (
          <div className="px-3 pb-1.5 shrink-0">
            <div
              className="rounded-2xl border px-3.5 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2"
              style={
                isPaidOpenRouterBlockedBySharedKey
                  ? {
                      background: isLight ? 'rgba(254, 242, 242, 0.94)' : 'rgba(185, 28, 28, 0.16)',
                      borderColor: isLight ? 'rgba(220, 38, 38, 0.35)' : 'rgba(248, 113, 113, 0.35)',
                      color: isLight ? '#991b1b' : 'var(--ai-error)',
                    }
                  : {
                      background: isLight ? 'rgba(255, 251, 235, 0.94)' : 'rgba(217, 119, 6, 0.16)',
                      borderColor: isLight ? 'rgba(217, 119, 6, 0.35)' : 'rgba(251, 191, 36, 0.34)',
                      color: isLight ? '#92400e' : 'var(--ai-tertiary)',
                    }
              }
            >
              <div className="flex items-start gap-2 min-w-0 flex-1 leading-snug">
                <Icon name="AlertTriangle" size={14} className="shrink-0 mt-0.5" />
                <span>
                  {isPaidOpenRouterBlockedBySharedKey
                    ? isJa
                      ? `共有キー経路では課金事故防止のため :free モデルのみ許可されています（選択中: ${activeModelId}）。BYOKキーを設定するか無料モデルへ切り替えてください。`
                      : `Shared backend key allows :free models only (selected: ${activeModelId}). Configure a personal OpenRouter BYOK key or switch to a :free model.`
                    : isJa
                    ? `BYOK 有料モデル選択中（${activeModelId}${
                        selectedModelMeta?.pricing && !selectedModelMeta.pricing.isDynamic
                          ? ` · 入力 ${formatUsdPerMillion(selectedModelMeta.pricing.promptPerMillion)} / 出力 ${formatUsdPerMillion(selectedModelMeta.pricing.completionPerMillion)} per 1M tok`
                          : ''
                      }）— 送信時に個人の OpenRouter 残高へ課金されます。`
                    : `Paid BYOK model active (${activeModelId}${
                        selectedModelMeta?.pricing && !selectedModelMeta.pricing.isDynamic
                          ? ` · In ${formatUsdPerMillion(selectedModelMeta.pricing.promptPerMillion)} / Out ${formatUsdPerMillion(selectedModelMeta.pricing.completionPerMillion)} per 1M tok`
                          : ''
                      }) — sending messages bills your personal OpenRouter credits.`}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleSelectRouteModel('openrouter-free', 'openrouter/free')}
                  className="px-2.5 py-1 rounded-lg font-semibold cursor-pointer border"
                  style={{ borderColor: 'currentColor', background: 'transparent' }}
                >
                  {isJa ? 'openrouter/free へ' : 'Use openrouter/free'}
                </button>
                {isPaidOpenRouterBlockedBySharedKey && (
                  <button
                    type="button"
                    onClick={() => openApp('settings')}
                    className="px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
                    style={{
                      background: 'var(--ai-primary)',
                      color: 'var(--ai-on-primary)',
                    }}
                  >
                    {isJa ? 'BYOK設定' : 'BYOK Settings'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* First-Use Third-Party Privacy Notice Banner */}
        {!providerCfg.privacyNoticeDismissed && (
          <div className="px-3 pb-1.5 shrink-0">
            <div
              className="rounded-2xl border px-3.5 py-2.5 text-[11px] flex items-start justify-between gap-3"
              style={{
                background: isLight ? 'rgba(255, 247, 237, 0.92)' : 'rgba(154, 65, 0, 0.16)',
                borderColor: isLight ? 'rgba(154, 65, 0, 0.35)' : 'rgba(255, 182, 145, 0.32)',
                color: isLight ? '#7c2d12' : 'var(--ai-tertiary)',
              }}
            >
              <div className="flex items-start gap-2 leading-relaxed">
                <Icon name="Shield" size={14} className="shrink-0 mt-0.5" />
                <div>
                  {isJa
                    ? '無料AI経路（g4f / LLM7 / Pollinations / Kilo / OVH / OpenRouter :free）は第三者サーバーを経由します。個人情報や機密情報は入力しないでください。'
                    : 'Free AI routes (g4f, LLM7, Pollinations, Kilo, OVH, OpenRouter :free) send prompts through third-party servers. Do not submit personal or confidential data.'}
                </div>
              </div>
              <button
                type="button"
                onClick={dismissPrivacyNotice}
                className="px-2.5 py-1 rounded-lg font-semibold shrink-0 cursor-pointer whitespace-nowrap"
                style={{
                  background: isLight ? 'rgba(154, 65, 0, 0.14)' : 'rgba(255, 182, 145, 0.2)',
                }}
              >
                {isJa ? '了解' : 'Got it'}
              </button>
            </div>
          </div>
        )}

        {/* Optional Search Filter Bar */}
        {showSearchBar && (
          <div className="px-3 pb-1.5 shrink-0">
            <div
              className="rounded-2xl border px-3 py-1.5 flex items-center gap-2 text-xs"
              style={{
                background: 'var(--ai-surface-container)',
                borderColor: 'var(--ai-outline-variant)',
              }}
            >
              <Icon name="Search" size={13} style={{ color: 'var(--ai-on-surface-variant)' }} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isJa ? 'この会話のメッセージを検索...' : 'Search messages in this chat...'}
                className="flex-1 min-w-0 bg-transparent outline-none"
                style={{ color: 'var(--ai-on-surface)' }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <Icon name="X" size={13} />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Main Split Workspace: Chat Column + Optional Right HTML/SVG Live Preview */}
        <div className="flex-1 flex min-h-0 relative overflow-hidden">
          {/* Chat Column */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0 relative">
            {/* Scrollable Messages or Empty State */}
            <div className="flex-1 overflow-y-auto px-3 sm:px-5 pt-3 pb-40 space-y-4">
              {activeConversation.messages.length === 0 && !isThinking ? (
                /* Empty State: 10 Random English Greetings + Wrapping Quick Suggestion Chips */
                <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center max-w-2xl mx-auto px-2 py-6 space-y-6">
                  <div
                    className="w-14 h-14 rounded-[22px] ai-glass-pane flex items-center justify-center"
                    style={{ color: 'var(--ai-primary)' }}
                  >
                    <Icon name="Sparkles" size={26} />
                  </div>

                  <div className="space-y-2">
                    <h1 className="text-xl sm:text-2xl font-bold tracking-tight leading-snug ai-font-display">
                      {greeting}
                    </h1>
                    <p
                      className="text-xs sm:text-sm leading-relaxed max-w-lg mx-auto"
                      style={{ color: 'var(--ai-on-surface-variant)' }}
                    >
                      {isJa
                        ? 'チップを押すと入力欄に文面が入ります。編集してそのまま送信できます。'
                        : 'Click any suggestion chip to load it into the input box so you can customize and send.'}
                    </p>
                  </div>

                  {/* Wrapping Quick Suggestion Chips (zero clipping/truncation) */}
                  <div className="flex flex-wrap justify-center gap-2 w-full">
                    {quickChips.map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={() => handleChipClick(chip.prompt)}
                        className="px-3.5 py-2 rounded-full text-xs font-semibold ai-glass-card transition hover:brightness-110 active:scale-[0.98] cursor-pointer flex items-center gap-1.5"
                        style={{ color: 'var(--ai-on-surface)' }}
                      >
                        <Icon name="Sparkles" size={12} style={{ color: 'var(--ai-primary)' }} />
                        <span>{chip.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : filteredMessages.length === 0 ? (
                <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center p-6 space-y-3">
                  <Icon name="Search" size={22} style={{ color: 'var(--ai-primary)' }} />
                  <div className="text-sm font-semibold">
                    {isJa
                      ? `「${searchQuery}」に一致するメッセージがありません`
                      : `No messages matching "${searchQuery}"`}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer"
                    style={{
                      background: 'var(--ai-surface-highest)',
                      color: 'var(--ai-on-surface)',
                    }}
                  >
                    {isJa ? '検索をクリア' : 'Clear Search'}
                  </button>
                </div>
              ) : (
                <div className="max-w-3xl mx-auto w-full space-y-4">
                  {filteredMessages.map((m) => {
                    const isUser = m.sender === 'user';
                    const showJson = Boolean(jsonOpenIds[m.id]);
                    const previewable = !isUser && !m.isError ? extractHtmlOrSvgBlock(m.text) : null;
                    const metaParts =
                      !isUser && !m.isError
                        ? m.isLocalFallback
                          ? [isJa ? 'ローカル' : 'Local']
                          : [m.routeLabel, m.modelName].filter((s): s is string =>
                              Boolean(s && s.trim())
                            )
                        : [];
                    const metaText = metaParts.join(' · ');

                    return (
                      <div
                        key={m.id}
                        className={`flex gap-2.5 sm:gap-3 ${
                          isUser ? 'justify-end' : 'justify-start'
                        }`}
                      >
                        {!isUser && (
                          <div
                            className="w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5"
                            style={{
                              background: m.isError
                                ? 'var(--ai-error-container)'
                                : 'var(--ai-surface-container)',
                              borderColor: m.isError
                                ? 'var(--ai-error)'
                                : 'var(--ai-outline-variant)',
                              color: m.isError ? 'var(--ai-on-error-container)' : 'var(--ai-primary)',
                            }}
                          >
                            <Icon
                              name={m.isError ? 'AlertCircle' : m.genUiSpec ? 'Sparkles' : 'Bot'}
                              size={15}
                            />
                          </div>
                        )}

                        <div
                          className={`rounded-[20px] px-4 py-3 text-sm leading-relaxed min-w-0 ${
                            isUser ? 'max-w-[85%] sm:max-w-[78%]' : 'flex-1'
                          } ${!isUser && !m.isError ? 'ai-glass-card space-y-2.5' : ''}`}
                          style={
                            isUser
                              ? {
                                  background: 'var(--ai-user-bubble-bg)',
                                  color: 'var(--ai-user-bubble-text)',
                                }
                              : m.isError
                              ? {
                                  background: 'var(--ai-error-container)',
                                  color: 'var(--ai-on-error-container)',
                                  border: '1px solid var(--ai-error)',
                                }
                              : undefined
                          }
                        >
                          {/* User Attached Files / Image Thumbnails */}
                          {isUser && m.attachments && m.attachments.length > 0 && (
                            <div className="flex flex-wrap gap-2 mb-2">
                              {m.attachments.map((att) => (
                                <div
                                  key={att.id}
                                  className="flex items-center gap-2 px-2 py-1 rounded-xl bg-black/20 text-xs"
                                >
                                  {att.previewUrl ? (
                                    <img
                                      src={att.previewUrl}
                                      alt={att.name}
                                      className="w-9 h-9 rounded-lg object-cover shrink-0"
                                    />
                                  ) : (
                                    <Icon name="FileText" size={14} className="shrink-0" />
                                  )}
                                  <div className="min-w-0 max-w-[140px]">
                                    <div className="truncate font-medium text-[11px]">{att.name}</div>
                                    <div className="text-[10px] opacity-80">{formatBytes(att.size)}</div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Real-Only Collapsible Thinking Accordion */}
                          {!isUser && m.thinking && (
                            <details
                              className="rounded-xl border px-3 py-2 text-xs"
                              style={{
                                background: 'var(--ai-surface-low)',
                                borderColor: 'var(--ai-outline-variant)',
                              }}
                            >
                              <summary
                                className="cursor-pointer font-semibold flex items-center gap-1.5 select-none"
                                style={{ color: 'var(--ai-primary)' }}
                              >
                                <span>
                                  Thinking
                                  {typeof m.thinkingMs === 'number'
                                    ? `（${(m.thinkingMs / 1000).toFixed(1)}秒）`
                                    : ''}
                                </span>
                              </summary>
                              <div
                                className="mt-2 pt-2 border-t whitespace-pre-wrap text-[11.5px] ai-font-mono select-text break-words"
                                style={{
                                  borderColor: 'var(--ai-outline-variant)',
                                  color: 'var(--ai-on-surface-variant)',
                                }}
                              >
                                {m.thinking}
                              </div>
                            </details>
                          )}

                          {!isUser && m.fallbackNotice && (
                            <div
                              className="text-[11px] px-2.5 py-1.5 rounded-xl border"
                              style={{
                                background: 'var(--ai-surface-low)',
                                borderColor: 'var(--ai-outline-variant)',
                                color: 'var(--ai-on-surface-variant)',
                              }}
                            >
                              {m.fallbackNotice}
                            </div>
                          )}

                          {m.isError ? (
                            <div className="space-y-2">
                              <div className="font-semibold text-sm">{m.text}</div>
                              {m.errorReason && (
                                <div className="text-xs whitespace-pre-wrap break-words opacity-90 leading-relaxed">
                                  {m.errorReason}
                                </div>
                              )}
                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                {m.sourcePrompt && (
                                  <button
                                    type="button"
                                    disabled={isThinking}
                                    onClick={() => void handleSend(m.sourcePrompt)}
                                    className="px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                                    style={{
                                      background: 'var(--ai-error)',
                                      color: isLight ? '#ffffff' : '#370609',
                                    }}
                                  >
                                    <Icon name="RefreshCw" size={12} />
                                    <span>{isJa ? '再試行' : 'Retry'}</span>
                                  </button>
                                )}
                                {activeRoute !== 'auto' && (
                                  <button
                                    type="button"
                                    onClick={() => handleSelectRouteModel('auto', '')}
                                    className="px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer border"
                                    style={{
                                      borderColor: 'currentColor',
                                      background: 'transparent',
                                    }}
                                  >
                                    {isJa ? '自動フォールバックに戻す' : 'Switch back to Auto'}
                                  </button>
                                )}
                              </div>
                            </div>
                          ) : (
                            <div className="whitespace-pre-wrap select-text break-words">
                              {highlightMatchedText(m.text, searchQuery)}
                            </div>
                          )}

                          {/* HTML / SVG Live Preview Trigger */}
                          {previewable && (
                            <div className="pt-1 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  playSound('click');
                                  setPreviewPanel({
                                    messageId: m.id,
                                    kind: previewable.kind,
                                    code: previewable.code,
                                    srcDoc: previewable.srcDoc,
                                    tab: 'preview',
                                    reloadNonce: 0,
                                  });
                                }}
                                className="px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition hover:brightness-110"
                                style={{
                                  background: 'var(--ai-primary)',
                                  color: 'var(--ai-on-primary)',
                                }}
                              >
                                <Icon name="Eye" size={13} />
                                <span>
                                  {isJa
                                    ? `${previewable.kind.toUpperCase()} ライブプレビュー`
                                    : `Open ${previewable.kind.toUpperCase()} Preview`}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(previewable.code).catch(() => {});
                                  addNotification({
                                    title: 'AI Assistant',
                                    message: isJa ? 'コードをコピーしました' : 'Code copied',
                                  });
                                }}
                                className="px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1 cursor-pointer border"
                                style={{
                                  background: 'var(--ai-surface-high)',
                                  borderColor: 'var(--ai-outline-variant)',
                                  color: 'var(--ai-on-surface)',
                                }}
                              >
                                <Icon name="Copy" size={12} />
                                <span>{isJa ? 'コピー' : 'Copy'}</span>
                              </button>
                            </div>
                          )}

                          {/* GenUI Renderer (preserved & integrated with fallback) */}
                          {!isUser && m.genUiSpec && (
                            <div className="pt-1 space-y-2.5">
                              {showJson ? (
                                <pre
                                  className="rounded-xl border p-3 text-[11px] ai-font-mono overflow-x-auto select-text"
                                  style={{
                                    background: 'var(--ai-surface-lowest)',
                                    borderColor: 'var(--ai-outline-variant)',
                                  }}
                                >
                                  {JSON.stringify(m.genUiSpec, null, 2)}
                                </pre>
                              ) : (
                                <GlasispectGenUIRenderer
                                  spec={m.genUiSpec}
                                  isLight={isLight}
                                  onAction={handleGenUiAction}
                                  activeTrackKey={activeTrackKey}
                                />
                              )}
                              <div
                                className="flex items-center justify-between gap-2 pt-1.5 border-t text-[10.5px]"
                                style={{
                                  borderColor: 'var(--ai-outline-variant)',
                                  color: 'var(--ai-on-surface-variant)',
                                }}
                              >
                                <span className="ai-font-mono">json-render</span>
                                <div className="flex items-center gap-2.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setJsonOpenIds((prev) => ({ ...prev, [m.id]: !prev[m.id] }))
                                    }
                                    className="underline cursor-pointer"
                                  >
                                    {showJson ? 'UI' : 'JSON'}
                                  </button>
                                  {m.sourcePrompt && (
                                    <button
                                      type="button"
                                      disabled={isThinking}
                                      onClick={() => void handleSend(m.sourcePrompt)}
                                      className="underline cursor-pointer disabled:opacity-40"
                                    >
                                      {isJa ? '再生成' : 'Regenerate'}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Separated Mono Metadata Footer (route · actual model, hidden when unknown) */}
                          <div
                            className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[10.5px] ai-font-mono"
                            style={{
                              color: isUser
                                ? 'rgba(255, 255, 255, 0.78)'
                                : m.isError
                                ? 'inherit'
                                : 'var(--ai-on-surface-variant)',
                            }}
                          >
                            <span className="truncate">
                              {metaText ? (
                                m.isLocalFallback ? (
                                  <span style={{ color: 'var(--ai-tertiary)' }}>{metaText}</span>
                                ) : (
                                  metaText
                                )
                              ) : null}
                            </span>
                            <span className="tabular-nums shrink-0">{formatTime(m.timestamp)}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {/* On-demand Puter.js Sign-In Prompt */}
                  {puterLoginPrompt && (
                    <div
                      className="rounded-2xl border p-3.5 text-xs space-y-2 ai-glass-card"
                      style={{ borderColor: 'var(--ai-primary)' }}
                    >
                      <div className="font-bold" style={{ color: 'var(--ai-primary)' }}>
                        {isJa ? 'Puter.js アカウントログイン案内' : 'Puter.js Account Sign-In'}
                      </div>
                      <p className="leading-relaxed" style={{ color: 'var(--ai-on-surface-variant)' }}>
                        {isJa
                          ? 'Puter.js 経路を利用するには Puter アカウントへのログインが必要です。ログイン後にメッセージをもう一度送信してください。'
                          : 'Puter.js requires signing in to your Puter account. Resend after signing in.'}
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={puterSigningIn}
                          onClick={() => void handlePuterSignInClick()}
                          className="px-3.5 py-1.5 rounded-full font-semibold cursor-pointer disabled:opacity-50"
                          style={{
                            background: 'var(--ai-primary)',
                            color: 'var(--ai-on-primary)',
                          }}
                        >
                          {puterSigningIn
                            ? isJa
                              ? 'ログイン処理中...'
                              : 'Signing in...'
                            : isJa
                            ? 'Puter にログイン'
                            : 'Sign in to Puter'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPuterLoginPrompt(false)}
                          className="px-3 py-1.5 rounded-full cursor-pointer"
                          style={{ background: 'var(--ai-surface-high)' }}
                        >
                          {isJa ? '閉じる' : 'Dismiss'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Live Streaming Indicator */}
                  {isThinking && (
                    <div className="flex gap-2.5 sm:gap-3">
                      <div
                        className="w-8 h-8 rounded-xl border flex items-center justify-center shrink-0"
                        style={{
                          background: 'var(--ai-surface-container)',
                          borderColor: 'var(--ai-outline-variant)',
                          color: 'var(--ai-primary)',
                        }}
                      >
                        <Icon name={genUiEnabled ? 'Sparkles' : 'Bot'} size={15} />
                      </div>
                      <div className="flex-1 min-w-0 rounded-[20px] px-4 py-3 ai-glass-card space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2 h-2 rounded-full animate-pulse shrink-0"
                              style={{ background: 'var(--ai-primary)' }}
                            />
                            <span className="font-medium truncate">
                              {statusEvent?.detail ||
                                (isJa ? 'AI 経路へ接続中...' : 'Connecting to AI route...')}
                            </span>
                          </div>
                          {statusEvent?.label && (
                            <span
                              className="ai-font-mono text-[10px] shrink-0"
                              style={{ color: 'var(--ai-on-surface-variant)' }}
                            >
                              {statusEvent.label}
                            </span>
                          )}
                        </div>

                        {typeof statusEvent?.progress === 'number' && (
                          <div
                            className="w-full h-1.5 rounded-full overflow-hidden"
                            style={{ background: 'var(--ai-surface-highest)' }}
                          >
                            <div
                              className="h-full transition-all duration-300"
                              style={{
                                width: `${Math.max(4, Math.min(100, statusEvent.progress))}%`,
                                background: 'var(--ai-primary)',
                              }}
                            />
                          </div>
                        )}

                        {streamingThinking && (
                          <div
                            className="rounded-xl border p-2.5 text-[11px] ai-font-mono whitespace-pre-wrap break-words"
                            style={{
                              background: 'var(--ai-surface-low)',
                              borderColor: 'var(--ai-outline-variant)',
                              color: 'var(--ai-on-surface-variant)',
                            }}
                          >
                            {streamingThinking}
                          </div>
                        )}

                        {streamingText && (
                          <div className="text-sm leading-relaxed whitespace-pre-wrap select-text break-words">
                            {streamingText}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Floating Bottom Multiline Input Bar (Step 5) */}
            <div className="absolute bottom-0 inset-x-0 px-3 sm:px-5 pb-3 pt-4 pointer-events-none z-20 bg-gradient-to-t from-[var(--ai-surface)] via-[var(--ai-surface)]/80 to-transparent">
              <div className="max-w-3xl mx-auto pointer-events-auto space-y-2">
                {/* Honest Vision Capability Warning when image attached to non-vision model */}
                {hasImageAttachment && !visionCapability.supported && (
                  <div
                    className="rounded-2xl border px-3.5 py-2 text-xs flex items-center justify-between gap-2"
                    style={{
                      background: 'var(--ai-error-container)',
                      borderColor: 'var(--ai-error)',
                      color: 'var(--ai-on-error-container)',
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Icon name="AlertTriangle" size={14} className="shrink-0" />
                      <span className="leading-snug">
                        {isJa ? visionCapability.reasonJa : visionCapability.reasonEn}
                      </span>
                    </div>
                  </div>
                )}

                {/* File Size / Read Error */}
                {attachmentError && (
                  <div
                    className="rounded-2xl border px-3.5 py-2 text-xs flex items-center justify-between gap-2"
                    style={{
                      background: 'var(--ai-error-container)',
                      borderColor: 'var(--ai-error)',
                      color: 'var(--ai-on-error-container)',
                    }}
                  >
                    <span className="leading-snug">{attachmentError}</span>
                    <button
                      type="button"
                      onClick={() => setAttachmentError(null)}
                      className="p-1 cursor-pointer shrink-0"
                    >
                      <Icon name="X" size={13} />
                    </button>
                  </div>
                )}

                {/* Floating Glass Composer Card */}
                <div className="rounded-[24px] ai-glass-float p-2.5 space-y-2">
                  {/* Real Attached Chips (renders ONLY when user actually attached files) */}
                  {attachments.length > 0 && (
                    <div className="flex flex-wrap gap-2 px-1 pt-0.5">
                      {attachments.map((att) => (
                        <div
                          key={att.id}
                          className="flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-xl border text-xs"
                          style={{
                            background: 'var(--ai-surface-container)',
                            borderColor: 'var(--ai-outline-variant)',
                            color: 'var(--ai-on-surface)',
                          }}
                        >
                          {att.kind === 'image' && att.dataUrl ? (
                            <img
                              src={att.dataUrl}
                              alt={att.name}
                              className="w-8 h-8 rounded-lg object-cover shrink-0"
                            />
                          ) : (
                            <div
                              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                              style={{ background: 'var(--ai-surface-highest)' }}
                            >
                              <Icon name="FileText" size={14} style={{ color: 'var(--ai-primary)' }} />
                            </div>
                          )}
                          <div className="min-w-0 max-w-[140px]">
                            <div className="truncate font-semibold text-[11px]">{att.name}</div>
                            <div
                              className="text-[10px] ai-font-mono"
                              style={{ color: 'var(--ai-on-surface-variant)' }}
                            >
                              {formatBytes(att.size)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setAttachments((prev) => prev.filter((a) => a.id !== att.id));
                              setAttachmentError(null);
                            }}
                            aria-label={isJa ? `${att.name}を削除` : `Remove ${att.name}`}
                            className="p-1 rounded-full hover:bg-rose-500/20 cursor-pointer shrink-0"
                          >
                            <Icon name="X" size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSend();
                    }}
                    className="flex items-end gap-2"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept="image/*,.txt,.md,.json,.csv,.html,.css,.js,.ts,.tsx,.svg"
                      onChange={handleFilePick}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={isThinking}
                      onClick={() => fileInputRef.current?.click()}
                      aria-label={isJa ? '画像・ファイルを添付' : 'Attach image or file'}
                      title={
                        isJa
                          ? '画像・テキストファイルを添付（画像4MB / テキスト200KBまで）'
                          : 'Attach image or text file (max 4MB image / 200KB text)'
                      }
                      className="w-10 h-10 rounded-full flex items-center justify-center border transition cursor-pointer shrink-0 disabled:opacity-45"
                      style={{
                        background: 'var(--ai-surface-container)',
                        borderColor: 'var(--ai-outline-variant)',
                        color: 'var(--ai-on-surface)',
                      }}
                    >
                      <Icon name="Paperclip" size={16} />
                    </button>

                    <textarea
                      ref={textareaRef}
                      rows={1}
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onCompositionStart={() => {
                        isComposingRef.current = true;
                      }}
                      onCompositionEnd={() => {
                        isComposingRef.current = false;
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey && !isComposingRef.current) {
                          e.preventDefault();
                          void handleSend();
                        }
                      }}
                      placeholder={
                        genUiEnabled
                          ? isJa
                            ? '作りたいUIや質問を入力（Enter送信 / Shift+Enter改行）...'
                            : 'Describe a UI or ask anything (Enter to send, Shift+Enter newline)...'
                          : isJa
                          ? 'メッセージを入力（Enter送信 / Shift+Enter改行）...'
                          : 'Ask anything, generate HTML/SVG, or paste code (Enter to send)...'
                      }
                      className="flex-1 min-w-0 bg-transparent px-2 py-2 text-sm leading-snug outline-none resize-none max-h-[160px]"
                      style={{ color: 'var(--ai-on-surface)' }}
                    />

                    <button
                      type="submit"
                      disabled={
                        isThinking ||
                        blockedByVision ||
                        (!input.trim() && attachments.length === 0)
                      }
                      aria-label={isJa ? '送信' : 'Send'}
                      className="h-10 px-4 rounded-full font-semibold text-xs flex items-center gap-1.5 transition hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer shrink-0 whitespace-nowrap shadow-sm"
                      style={{
                        background: 'var(--ai-user-bubble-bg)',
                        color: 'var(--ai-user-bubble-text)',
                      }}
                    >
                      <Icon
                        name={isThinking ? 'Loader2' : 'Send'}
                        size={14}
                        className={isThinking ? 'animate-spin' : ''}
                      />
                      <span>{isThinking ? (isJa ? '生成中' : 'Sending') : isJa ? '送信' : 'Send'}</span>
                    </button>
                  </form>
                </div>
              </div>
            </div>
          </div>

          {/* Right Split (Wide) / Full Overlay (Compact & Mobile) HTML & SVG Live Preview Pane */}
          {previewPanel && (
            <section
              aria-label={isJa ? 'HTML/SVG ライブプレビュー' : 'HTML/SVG Live Preview'}
              className={
                isWidePreview
                  ? 'w-[45%] shrink-0 h-full p-2.5 pl-1 flex flex-col min-h-0 z-20'
                  : 'absolute inset-0 z-40 p-2.5 flex flex-col min-h-0'
              }
              style={!isWidePreview ? { background: 'var(--ai-surface)' } : undefined}
            >
              <div className="h-full w-full rounded-[24px] ai-glass-pane flex flex-col min-h-0 overflow-hidden">
                {/* Preview Header with Liquid Glass Preview ⇄ Code Segmented Switch (Step 3) */}
                <div
                  className="px-3.5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
                  style={{ borderColor: 'var(--ai-outline-variant)' }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="px-2 py-0.5 rounded-md text-[10px] font-bold ai-font-mono uppercase shrink-0"
                      style={{
                        background: 'var(--ai-surface-highest)',
                        color: 'var(--ai-primary)',
                      }}
                    >
                      {previewPanel.kind}
                    </span>
                    <LiquidGlassSegmentedControl
                      roleType="tablist"
                      ariaLabel={isJa ? 'プレビューとコードの切替' : 'Switch between Preview and Code'}
                      options={previewTabOptions}
                      value={previewPanel.tab}
                      onChange={(tab) => {
                        playSound('click');
                        setPreviewPanel((prev) => (prev ? { ...prev, tab } : null));
                      }}
                      size="sm"
                    />
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {previewPanel.tab === 'preview' && (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewPanel((prev) =>
                            prev ? { ...prev, reloadNonce: prev.reloadNonce + 1 } : null
                          )
                        }
                        title={isJa ? '再読み込み' : 'Reload Preview'}
                        aria-label={isJa ? '再読み込み' : 'Reload Preview'}
                        className="p-2 rounded-xl border cursor-pointer"
                        style={{
                          background: 'var(--ai-surface-container)',
                          borderColor: 'var(--ai-outline-variant)',
                        }}
                      >
                        <Icon name="RefreshCw" size={13} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(previewPanel.code).catch(() => {});
                        addNotification({
                          title: 'AI Preview',
                          message: isJa ? 'コードをコピーしました' : 'Code copied',
                        });
                      }}
                      title={isJa ? 'コードをコピー' : 'Copy Code'}
                      aria-label={isJa ? 'コードをコピー' : 'Copy Code'}
                      className="p-2 rounded-xl border cursor-pointer"
                      style={{
                        background: 'var(--ai-surface-container)',
                        borderColor: 'var(--ai-outline-variant)',
                      }}
                    >
                      <Icon name="Copy" size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewPanel(null)}
                      title={isJa ? 'プレビューを閉じる' : 'Close Preview'}
                      aria-label={isJa ? 'プレビューを閉じる' : 'Close Preview'}
                      className="p-2 rounded-xl border cursor-pointer hover:bg-rose-500/20"
                      style={{
                        background: 'var(--ai-surface-container)',
                        borderColor: 'var(--ai-outline-variant)',
                      }}
                    >
                      <Icon name="X" size={13} />
                    </button>
                  </div>
                </div>

                {/* Preview Iframe (strictly sandbox="allow-scripts", NEVER allow-same-origin) or Code View */}
                {previewPanel.tab === 'preview' ? (
                  <iframe
                    key={`${previewPanel.messageId}-${previewPanel.reloadNonce}`}
                    title="AI HTML/SVG Live Preview"
                    sandbox="allow-scripts"
                    srcDoc={previewPanel.srcDoc}
                    className="flex-1 w-full h-full border-0"
                    style={{ background: '#0b0e15' }}
                  />
                ) : (
                  <pre
                    className="flex-1 overflow-auto p-4 text-xs ai-font-mono select-text leading-relaxed whitespace-pre-wrap break-all"
                    style={{
                      background: 'var(--ai-surface-lowest)',
                      color: 'var(--ai-on-surface)',
                    }}
                  >
                    {previewPanel.code}
                  </pre>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

export function AIAssistantApp() {
  return (
    <LiquidGlassFilterProvider>
      <AIAssistantWorkspace />
    </LiquidGlassFilterProvider>
  );
}
