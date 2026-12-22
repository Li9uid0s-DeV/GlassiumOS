import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { Icon } from '../Icon';
import { useOS } from '../OSContext';
import {
  requestAIChat,
  loadAIProviderConfig,
  saveAIProviderConfig,
  doesSelectionSupportThinking,
  getAIUsageStats,
  getUsageResetTimeLabel,
  triggerPuterSignIn,
  type AIModelSelectionId,
  type AIThinkLevel,
  type AIProviderConfig,
  type AIStatusEvent,
  type AIUsageStats,
} from '../aiClient';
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
  genUiSpec?: GenUISpec | null;
  genUiModel?: string;
  sourcePrompt?: string;
  isError?: boolean;
  routeLabel?: string;
  modelName?: string;
  thinking?: string;
  thinkingMs?: number;
  fallbackNotice?: string;
  requiresPuterLogin?: boolean;
}

const STORAGE_KEY = 'glasis_ai_assistant_messages_v2';
const GENUI_PREF_KEY = 'glasis_ai_genui_enabled_v2';
const SELECTION_PREF_KEY = 'glasis_ai_model_selection_v1';
const THINK_PREF_KEY = 'glasis_ai_think_level_v1';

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

const MODEL_SELECTION_OPTIONS: Array<{
  id: AIModelSelectionId;
  labelJa: string;
  labelEn: string;
}> = [
  { id: 'auto', labelJa: '自動（9段フォールバック）', labelEn: 'Auto (9-Tier Fallback)' },
  { id: 'glassium-fast', labelJa: 'Glassium Fast（無料高速）', labelEn: 'Glassium Fast (Free)' },
  { id: 'glassium-pro', labelJa: 'Glassium Pro・Reasoning', labelEn: 'Glassium Pro · Reasoning' },
  { id: 'openrouter-free', labelJa: 'OpenRouter（無料モデル）', labelEn: 'OpenRouter (Free Models)' },
  { id: 'puter', labelJa: 'Puter.js（ログイン無料AI）', labelEn: 'Puter.js (Account Free AI)' },
  { id: 'byok', labelJa: 'マイAPIキー（BYOK）', labelEn: 'Personal API Key (BYOK)' },
  { id: 'gemini-nano', labelJa: 'Chrome Gemini Nano（端末内）', labelEn: 'Chrome Gemini Nano (On-Device)' },
  { id: 'webllm', labelJa: 'WebLLM（ブラウザ WebGPU）', labelEn: 'WebLLM (Browser WebGPU)' },
  { id: 'backend', labelJa: 'OS バックエンド（Gemini）', labelEn: 'OS Backend (Gemini)' },
];

const THINK_LEVELS: Array<{ id: AIThinkLevel; label: string }> = [
  { id: 'off', label: 'Off' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Med' },
  { id: 'high', label: 'High' },
];

const DEFAULT_WELCOME_MESSAGES_JA: Message[] = [
  {
    id: 'msg-welcome',
    sender: 'assistant',
    text: 'こんにちは。GlassiumOS 6 マルチ経路AIアシスタントです。APIキー未設定・未ログインでも無料AI経路の自動フォールバックで応答します。HTMLやSVGコードを生成すると右側のサンドボックスでライブプレビューできます。',
    timestamp: Date.now(),
  },
];

const DEFAULT_WELCOME_MESSAGES_EN: Message[] = [
  {
    id: 'msg-welcome',
    sender: 'assistant',
    text: 'Hello! I am your GlassiumOS 6 Multi-Route AI Assistant. No API key or login is required—automatic fallback routes handle requests seamlessly, and HTML/SVG code blocks can be previewed live in a sandboxed side panel.',
    timestamp: Date.now(),
  },
];

const TEMPLATES_JA = [
  {
    label: 'HTMLライブUI生成',
    prompt: 'グラスモーフィズム風のインタラクティブなポモドーロタイマーを1つのHTMLコード（```html）で作ってください。',
  },
  {
    label: 'SVGイラスト生成',
    prompt: '夜空とオーロラと山の風景を美しいSVGコード（```svg）で生成してください。',
  },
  {
    label: '技術比較アドバイス',
    prompt: 'TypeScript・Rust・Go の得意分野と選び方をわかりやすく比較してください。',
  },
  {
    label: '集中タスク設計',
    prompt: '2時間のディープワーク用のタイムラインとチェックリストを提案してください。',
  },
  {
    label: 'アルゴリズム解説',
    prompt: 'ダイクストラ法の仕組みとTypeScriptでの簡潔な実装例を教えてください。',
  },
];

const TEMPLATES_EN = [
  {
    label: 'Live HTML Widget',
    prompt: 'Create a sleek interactive glassmorphism Pomodoro timer in a single fenced ```html code block.',
  },
  {
    label: 'SVG Artwork',
    prompt: 'Generate a scenic night sky with aurora and mountains as a fenced ```svg code block.',
  },
  {
    label: 'Tech Comparison',
    prompt: 'Compare TypeScript, Rust, and Go strengths and when to choose each.',
  },
  {
    label: 'Focus Session',
    prompt: 'Design a 2-hour deep work schedule with a short actionable checklist.',
  },
  {
    label: 'Algorithm Guide',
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
      : `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;padding:16px;font-family:system-ui,-apple-system,sans-serif;background:#0b101d;color:#f8fafc;min-height:100vh;box-sizing:border-box;}</style></head><body>${code}</body></html>`;
    return { kind: 'html', code, srcDoc };
  }

  const svgFenceMatch = text.match(/```(?:svg|xml)\s*\n([\s\S]*?<svg[\s\S]*?<\/svg>[\s\S]*?)```/i);
  const rawSvgMatch = !svgFenceMatch ? text.match(/(<svg[\s\S]*?<\/svg>)/i) : null;
  const svgCode = (svgFenceMatch?.[1] || rawSvgMatch?.[1] || '').trim();
  if (svgCode) {
    const srcDoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:#0b101d;overflow:auto;padding:16px;box-sizing:border-box;}svg{max-width:100%;max-height:100%;height:auto;}</style></head><body>${svgCode}</body></html>`;
    return { kind: 'svg', code: svgCode, srcDoc };
  }

  return null;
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
        className="bg-amber-400/35 text-amber-100 px-1 rounded border border-amber-300/40 font-semibold"
      >
        {part}
      </mark>
    ) : (
      part
    )
  );
}

export function AIAssistantApp() {
  const {
    playSound,
    language,
    theme,
    uiStyle,
    openApp,
    setTheme,
    addNotification,
  } = useOS();
  const isJa = language === 'ja';
  const isLight = theme === 'light';

  // GenUI defaults to OFF so zero-key multi-route chat works immediately (and even ON safely falls back to chat)
  const [genUiEnabled, setGenUiEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(GENUI_PREF_KEY);
      if (saved === 'true') return true;
      if (saved === 'false') return false;
    } catch {
      // ignore
    }
    return false;
  });

  const [providerCfg, setProviderCfg] = useState<AIProviderConfig>(() => loadAIProviderConfig());
  const [modelSelection, setModelSelection] = useState<AIModelSelectionId>(() => {
    try {
      const saved = localStorage.getItem(SELECTION_PREF_KEY) as AIModelSelectionId | null;
      if (saved && MODEL_SELECTION_OPTIONS.some((o) => o.id === saved)) return saved;
    } catch {
      // ignore
    }
    return 'auto';
  });
  const [thinkLevel, setThinkLevel] = useState<AIThinkLevel>(() => {
    try {
      const saved = localStorage.getItem(THINK_PREF_KEY) as AIThinkLevel | null;
      if (saved && ['off', 'low', 'medium', 'high'].includes(saved)) return saved;
    } catch {
      // ignore
    }
    return 'off';
  });

  const [messages, setMessages] = useState<Message[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    return isJa ? DEFAULT_WELCOME_MESSAGES_JA : DEFAULT_WELCOME_MESSAGES_EN;
  });

  const [usageStats, setUsageStats] = useState<AIUsageStats>(() => getAIUsageStats());
  const [showUsageCard, setShowUsageCard] = useState(false);

  const [input, setInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [senderFilter, setSenderFilter] = useState<'all' | 'user' | 'assistant'>('all');
  const [isThinking, setIsThinking] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [streamingThinking, setStreamingThinking] = useState('');
  const [statusEvent, setStatusEvent] = useState<AIStatusEvent | null>(null);
  const [puterLoginPrompt, setPuterLoginPrompt] = useState(false);
  const [puterSigningIn, setPuterSigningIn] = useState(false);
  const [jsonOpenIds, setJsonOpenIds] = useState<Record<string, boolean>>({});
  const [activeTrackKey, setActiveTrackKey] = useState<string | null>(null);

  // Right split panel for HTML/SVG live preview (sandbox="allow-scripts" ONLY, never allow-same-origin)
  const [previewPanel, setPreviewPanel] = useState<{
    messageId: string;
    kind: 'html' | 'svg';
    code: string;
    srcDoc: string;
    reloadNonce: number;
  } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<Message[]>(messages);
  messagesRef.current = messages;

  useEffect(() => {
    const onCfgChange = () => setProviderCfg(loadAIProviderConfig());
    const onUsageChange = () => setUsageStats(getAIUsageStats());
    window.addEventListener('glassium-ai-config-changed', onCfgChange);
    window.addEventListener('glassium-ai-usage-changed', onUsageChange);
    return () => {
      window.removeEventListener('glassium-ai-config-changed', onCfgChange);
      window.removeEventListener('glassium-ai-usage-changed', onUsageChange);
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
      localStorage.setItem(SELECTION_PREF_KEY, modelSelection);
    } catch {
      // ignore
    }
  }, [modelSelection]);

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

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-60)));
    } catch {
      // ignore
    }
  }, [messages]);

  useEffect(() => {
    if (!searchQuery.trim()) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isThinking, streamingText, searchQuery]);

  const thinkCapability = useMemo(
    () => doesSelectionSupportThinking(modelSelection, providerCfg),
    [modelSelection, providerCfg]
  );

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return messages.filter((m) => {
      if (senderFilter !== 'all' && m.sender !== senderFilter) return false;
      if (!q) return true;
      return m.text.toLowerCase().includes(q);
    });
  }, [messages, searchQuery, senderFilter]);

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
      const textToSend = (customPrompt || input).trim();
      if (!textToSend || isThinking) return;

      playSound('click');
      const userMsg: Message = {
        id: `msg-${Date.now()}`,
        sender: 'user',
        text: textToSend,
        timestamp: Date.now(),
      };

      // Build conversation history from prior non-error messages BEFORE appending userMsg
      const priorHistory = messagesRef.current
        .filter((m) => !m.isError && m.id !== 'msg-welcome' && m.text.trim().length > 0)
        .slice(-16)
        .map((m) => ({
          role: m.sender === 'assistant' ? 'assistant' : 'user',
          content: m.text,
        }));

      setMessages((prev) => [...prev, userMsg]);
      if (!customPrompt) setInput('');
      setIsThinking(true);
      setStreamingText('');
      setStreamingThinking('');
      setStatusEvent(null);
      setPuterLoginPrompt(false);

      let genUiFallbackNote: string | undefined;

      try {
        // GenUI is separated from standard chat: if GenUI is ON, try it first; on ANY failure, fall back to the 9-tier chat chain!
        if (genUiEnabled) {
          setStatusEvent({
            tierId: 'backend-gemini',
            label: 'GenUI',
            detail: isJa ? 'json-render UI を生成中...' : 'Synthesizing json-render UI...',
          });
          try {
            const isMusicRequest = /曲|音楽|BGM|プレイリスト|選曲|song|music|playlist|track/i.test(
              textToSend
            );
            const data = await requestGenerativeUI({
              prompt: textToSend,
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
              routeLabel: 'GenUI (バックエンド)',
              modelName: data.model,
              sourcePrompt: textToSend,
            };
            setMessages((prev) => [...prev, assistantMsg]);
            return;
          } catch {
            genUiFallbackNote = isJa
              ? 'GenUI バックエンドが未設定または応答不可のため、通常AIフォールバック経路で応答しました。'
              : 'GenUI backend unavailable; answered via standard AI fallback chain.';
          }
        }

        const effectiveThinkLevel: AIThinkLevel = thinkCapability.supported ? thinkLevel : 'off';
        const data = await requestAIChat({
          message: textToSend,
          history: priorHistory,
          selection: modelSelection,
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

        const replyText = data.reply || (isJa ? '応答を取得しました。' : 'Response received.');
        const assistantId = `msg-${Date.now() + 1}`;
        const assistantMsg: Message = {
          id: assistantId,
          sender: 'assistant',
          text: replyText,
          timestamp: Date.now(),
          routeLabel: data.routeLabel || 'AI',
          modelName: data.model || '',
          thinking: data.thinking,
          thinkingMs: data.thinkingMs,
          fallbackNotice: genUiFallbackNote || data.fallbackNotice,
          requiresPuterLogin: data.requiresPuterLogin,
          sourcePrompt: textToSend,
        };
        setMessages((prev) => [...prev, assistantMsg]);
        setUsageStats(getAIUsageStats());

        // Auto-open live preview on desktop when reply contains HTML or SVG block
        const previewBlock = extractHtmlOrSvgBlock(replyText);
        if (previewBlock && typeof window !== 'undefined' && window.innerWidth >= 768) {
          setPreviewPanel({
            messageId: assistantId,
            kind: previewBlock.kind,
            code: previewBlock.code,
            srcDoc: previewBlock.srcDoc,
            reloadNonce: 0,
          });
        }
      } catch (err) {
        const errWithMeta = err as Error & { requiresPuterLogin?: boolean };
        if (errWithMeta?.requiresPuterLogin) {
          setPuterLoginPrompt(true);
        }
        const errMsg =
          err instanceof Error
            ? err.message
            : isJa
            ? 'AI からの応答取得に失敗しました。'
            : 'Failed to get a response from the AI service.';
        setMessages((prev) => [
          ...prev,
          {
            id: `msg-${Date.now() + 1}`,
            sender: 'assistant',
            text:
              modelSelection !== 'auto'
                ? isJa
                  ? `手動選択した経路での応答に失敗しました（自動切替は無効）:\n${errMsg}`
                  : `Manual route failed (auto-fallback disabled):\n${errMsg}`
                : errMsg,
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
      genUiEnabled,
      input,
      isJa,
      isThinking,
      modelSelection,
      playSound,
      theme,
      thinkCapability.supported,
      thinkLevel,
      uiStyle,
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
          coverGradient: 'linear-gradient(135deg, #0ea5e9, #1d4ed8)',
          coverAccent: '#0ea5e9',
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

  const clearChat = () => {
    playSound('click');
    setSearchQuery('');
    setPreviewPanel(null);
    setPuterLoginPrompt(false);
    setMessages([
      {
        id: 'msg-welcome',
        sender: 'assistant',
        text: isJa
          ? 'チャット履歴をクリアしました。何でもお気軽にお尋ねください。'
          : 'Chat history cleared. Ask me anything whenever you are ready.',
        timestamp: Date.now(),
      },
    ]);
  };

  const formatTime = (ts: number) => {
    try {
      return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    } catch {
      return '';
    }
  };

  const templates = isJa ? TEMPLATES_JA : TEMPLATES_EN;
  const activePlanLabel = useMemo(() => {
    if (modelSelection === 'byok') return 'BYOK (Personal Key)';
    if (modelSelection === 'openrouter-free') {
      return providerCfg.openrouterKey.trim() ? 'OpenRouter (BYOK)' : 'OpenRouter (Free Shared)';
    }
    if (modelSelection === 'auto') {
      return isJa ? 'マルチ経路・無料自動フォールバック' : 'Multi-Route Auto Fallback';
    }
    const found = MODEL_SELECTION_OPTIONS.find((o) => o.id === modelSelection);
    return found ? (isJa ? found.labelJa : found.labelEn) : modelSelection;
  }, [isJa, modelSelection, providerCfg.openrouterKey]);

  const { dockMode, setDockMode } = useWindowMorphDock({
    subtitle: isThinking
      ? statusEvent?.detail || (isJa ? '生成中...' : 'Generating...')
      : genUiEnabled
      ? 'Generative UI + Fallback'
      : activePlanLabel,
    pillQuickActions: [
      { id: 'ai-q-clear', label: isJa ? '履歴をクリア' : 'Clear Chat', icon: 'Trash2', onClick: clearChat },
    ],
    items: [
      ...templates.map((t, idx) => ({
        id: `ai-tpl-${idx}`,
        label: t.label,
        icon: 'Sparkles',
        onClick: () => void handleSend(t.prompt),
      })),
      {
        id: 'ai-clear',
        label: isJa ? '履歴クリア' : 'Clear History',
        icon: 'Trash2',
        danger: true,
        onClick: clearChat,
      },
    ],
  });

  return (
    <div
      className={`h-full w-full flex flex-col select-none overflow-hidden relative ${
        isLight ? 'bg-slate-100 text-slate-900' : 'bg-[#0b101d] text-white'
      }`}
    >
      {/* Header Bar */}
      <div className="mx-3 mt-2.5 mb-1.5 os-floating-glass-bar rounded-[16px] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0 z-20">
        <div className="flex items-center gap-2 shrink-0">
          <div
            className={`w-8 h-8 rounded-xl border flex items-center justify-center ${
              isLight
                ? 'bg-sky-500/15 border-sky-500/30 text-sky-700'
                : 'bg-sky-500/20 border-sky-400/35 text-sky-300'
            }`}
          >
            <Icon name={genUiEnabled ? 'Sparkles' : 'Bot'} size={16} />
          </div>
          <div>
            <span className="text-sm font-semibold block leading-tight">
              {isJa ? 'AI アシスタント' : 'AI Assistant'}
            </span>
            <span className="text-[10px] opacity-60 font-mono">
              {usageStats.lastRouteLabel
                ? `${usageStats.lastRouteLabel}${usageStats.lastModel ? ` · ${usageStats.lastModel}` : ''}`
                : `${messages.length} msgs`}
            </span>
          </div>
        </div>

        {/* Model / Route Selector & Think Level Controls */}
        <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-[220px] justify-center">
          <select
            value={modelSelection}
            onChange={(e) => {
              playSound('click');
              setModelSelection(e.target.value as AIModelSelectionId);
            }}
            aria-label={isJa ? 'AIモデル・経路選択' : 'Select AI Route'}
            className={`px-2.5 py-1.5 rounded-xl text-[11.5px] font-semibold border outline-none cursor-pointer max-w-[220px] truncate ${
              isLight
                ? 'bg-white/90 border-slate-300 text-slate-900'
                : 'bg-slate-950/75 border-white/15 text-white'
            }`}
          >
            {MODEL_SELECTION_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id} className={isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'}>
                {isJa ? opt.labelJa : opt.labelEn}
              </option>
            ))}
          </select>

          {/* Think Level Pills (Disabled with tooltip when route does not support reasoning) */}
          <div
            title={isJa ? thinkCapability.reasonJa : thinkCapability.reasonEn}
            className={`flex items-center rounded-xl p-0.5 border ${
              !thinkCapability.supported
                ? isLight
                  ? 'bg-slate-200/70 border-slate-300 opacity-45 cursor-not-allowed'
                  : 'bg-black/25 border-white/10 opacity-45 cursor-not-allowed'
                : isLight
                ? 'bg-slate-900/[0.06] border-slate-900/10'
                : 'bg-black/35 border-white/12'
            }`}
          >
            <span className="px-1.5 text-[10px] font-mono opacity-70 select-none">Think</span>
            {THINK_LEVELS.map((lv) => {
              const active = thinkCapability.supported && thinkLevel === lv.id;
              return (
                <button
                  key={lv.id}
                  type="button"
                  disabled={!thinkCapability.supported}
                  onClick={() => {
                    playSound('click');
                    setThinkLevel(lv.id);
                  }}
                  className={`px-1.5 py-0.5 rounded-lg text-[10.5px] font-semibold transition ${
                    !thinkCapability.supported
                      ? 'cursor-not-allowed'
                      : active
                      ? isLight
                        ? 'bg-sky-600 text-white shadow-sm cursor-pointer'
                        : 'bg-sky-500/40 text-sky-100 cursor-pointer'
                      : 'opacity-70 hover:opacity-100 cursor-pointer'
                  }`}
                >
                  {lv.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Header Actions: Search / Usage / GenUI / Settings / Clear */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="hidden xl:flex items-center gap-1.5 os-glass-input rounded-xl px-2.5 py-1 w-40">
            <Icon name="Search" size={12} className="opacity-65 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isJa ? '履歴検索...' : 'Search...'}
              className="flex-1 min-w-0 bg-transparent text-[11px] outline-none"
            />
            {searchQuery && (
              <button type="button" onClick={() => setSearchQuery('')} className="opacity-60 hover:opacity-100 cursor-pointer">
                <Icon name="X" size={11} />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              playSound('click');
              setShowUsageCard((v) => !v);
            }}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition cursor-pointer flex items-center gap-1 ${
              showUsageCard
                ? 'bg-sky-500/25 border-sky-400/50 text-sky-200'
                : isLight
                ? 'bg-slate-200/80 border-slate-300 text-slate-700'
                : 'bg-white/[0.06] border-white/15 text-white/80'
            }`}
            title={isJa ? '本日の利用状況・経路情報 (Usage)' : 'Usage & Route Stats'}
          >
            <Icon name="Activity" size={12} />
            <span>Usage</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playSound('click');
              setGenUiEnabled((prev) => !prev);
            }}
            className={`px-2 py-1.5 rounded-xl text-[11px] font-semibold border transition cursor-pointer flex items-center gap-1 ${
              genUiEnabled
                ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-300'
                : isLight
                ? 'bg-slate-200/80 border-slate-300 text-slate-700'
                : 'bg-white/[0.06] border-white/15 text-white/70'
            }`}
            title={
              isJa
                ? 'GenUI（失敗時は通常AIチェーンへ自動フォールバック）'
                : 'Toggle GenUI (automatically falls back to standard AI chain on failure)'
            }
          >
            <Icon name="Sparkles" size={12} />
            <span>GenUI {genUiEnabled ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={() => openApp('settings')}
            className="p-1.5 rounded-xl os-glass-btn cursor-pointer"
            title={isJa ? 'AI 経路・APIキー設定を開く' : 'Open AI Route & Key Settings'}
          >
            <Icon name="Sliders" size={14} />
          </button>

          <button
            type="button"
            onClick={() => setDockMode(dockMode === 'pill' ? 'left' : 'pill')}
            className="p-1.5 rounded-xl os-glass-btn cursor-pointer"
            title={dockMode === 'pill' ? (isJa ? '左サイドドックへ展開' : 'Open Side Dock') : isJa ? '上部ピルへ戻す' : 'Top Pill'}
          >
            <Icon name="PanelLeft" size={14} />
          </button>

          <button
            type="button"
            onClick={clearChat}
            className="p-1.5 rounded-xl os-glass-btn cursor-pointer"
            title={isJa ? '履歴をクリア' : 'Clear history'}
          >
            <Icon name="Trash2" size={14} />
          </button>
        </div>
      </div>

      {/* Collapsible Usage Card (FIX 2 Integration) */}
      {showUsageCard && (
        <div className="mx-3 mb-1.5 rounded-2xl border px-4 py-3 text-xs shrink-0 z-10 os-floating-glass-bar space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold">
              <Icon name="Activity" size={14} className="text-sky-400" />
              <span>{isJa ? '本日のAI利用状況（端末計測）' : 'Today’s AI Usage (Device Count)'}</span>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-sky-500/20 text-sky-200 border border-sky-400/30">
                {activePlanLabel}
              </span>
            </div>
            <span className="text-[10.5px] opacity-65 font-mono">
              {isJa ? `リセット: ${getUsageResetTimeLabel(true)}` : `Resets: ${getUsageResetTimeLabel(false)}`}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="rounded-xl px-3 py-2 bg-black/25 border border-white/10">
              <div className="text-[10px] opacity-60">{isJa ? '本日の送信回数' : 'Requests Today'}</div>
              <div className="text-sm font-bold tabular-nums mt-0.5">{usageStats.requestsToday}</div>
            </div>
            <div className="rounded-xl px-3 py-2 bg-black/25 border border-white/10">
              <div className="text-[10px] opacity-60">{isJa ? '送受信文字数' : 'Characters'}</div>
              <div className="text-sm font-bold tabular-nums mt-0.5">{usageStats.charsToday.toLocaleString()}</div>
            </div>
            <div className="rounded-xl px-3 py-2 bg-black/25 border border-white/10">
              <div className="text-[10px] opacity-60">{isJa ? '画像生成/送信数' : 'Images'}</div>
              <div className="text-sm font-bold tabular-nums mt-0.5">{usageStats.imagesToday}</div>
            </div>
            <div className="rounded-xl px-3 py-2 bg-black/25 border border-white/10">
              <div className="text-[10px] opacity-60">{isJa ? '直近の応答経路' : 'Last Route'}</div>
              <div className="text-[11px] font-mono truncate mt-0.5">
                {usageStats.lastRouteLabel || '—'}
              </div>
            </div>
          </div>

          <div className="text-[10.5px] opacity-65 leading-relaxed">
            {isJa
              ? '※ 無料外部経路（LLM7 / Pollinations / Kilo / OVH / OpenRouter 等）の正確な残り枠は提供元から取得できないため、推測値ではなくこの端末での実測カウントのみを表示しています。'
              : 'Note: Free external providers do not expose exact remaining quotas; only actual device-counted usage is displayed.'}
          </div>
        </div>
      )}

      {/* First-Use Third-Party Privacy Notice Banner */}
      {!providerCfg.privacyNoticeDismissed && (
        <div
          className={`mx-3 mb-1.5 rounded-2xl border px-3.5 py-2.5 text-[11px] flex items-start justify-between gap-3 shrink-0 ${
            isLight
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-amber-500/10 border-amber-400/30 text-amber-100'
          }`}
        >
          <div className="flex items-start gap-2 leading-relaxed">
            <Icon name="Shield" size={14} className="text-amber-400 shrink-0 mt-0.5" />
            <div>
              {isJa
                ? '無料AI経路（g4f / LLM7 / Pollinations / Kilo / OVH / OpenRouter :free）は第三者サーバーを経由します。Kilo はプロンプトがログされる可能性があり、OpenRouter :free は学習等に利用される場合があります。g4f は規約グレーのため、個人情報や機密情報は入力しないでください。'
                : 'Free AI routes (g4f, LLM7, Pollinations, Kilo, OVH, OpenRouter :free) send prompts through third-party servers. Kilo may log prompts, OpenRouter :free may use inputs for training, and g4f is a ToS gray area—do not submit confidential or personal data.'}
            </div>
          </div>
          <button
            type="button"
            onClick={dismissPrivacyNotice}
            className="px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/35 font-semibold shrink-0 cursor-pointer"
          >
            {isJa ? '了解' : 'Got it'}
          </button>
        </div>
      )}

      {/* Main Split Workspace: Chat Stream (Left) + Optional Sandboxed HTML/SVG Live Preview (Right) */}
      <div className="flex-1 flex min-h-0 relative overflow-hidden">
        <div className={`flex-1 flex flex-col min-w-0 min-h-0 ${previewPanel ? 'md:border-r md:border-white/10' : ''}`}>
          {/* Mobile Search & Filter strip when active */}
          {searchQuery && (
            <div className="px-4 py-1.5 flex items-center justify-between gap-2 text-xs border-b border-white/10 shrink-0">
              <span>{isJa ? `検索中: "${searchQuery}"` : `Filtering: "${searchQuery}"`}</span>
              <div className="flex items-center gap-1">
                {(['all', 'user', 'assistant'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setSenderFilter(f)}
                    className={`px-2 py-0.5 rounded-lg text-[10.5px] cursor-pointer ${
                      senderFilter === f ? 'bg-sky-500/30 text-sky-200 font-semibold' : 'opacity-65'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className={`flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4 ${dockMode === 'left' ? 'pl-16' : ''}`}>
            {filteredMessages.length === 0 ? (
              <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center p-6 space-y-3">
                <div className="w-11 h-11 rounded-2xl os-floating-glass-bar flex items-center justify-center">
                  <Icon name="Search" size={20} className={isLight ? 'text-sky-600' : 'text-sky-300'} />
                </div>
                <div className="text-sm font-semibold">
                  {isJa ? `「${searchQuery}」に一致するメッセージがありません` : `No messages matching "${searchQuery}"`}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSenderFilter('all');
                  }}
                  className="px-3.5 py-1.5 rounded-xl os-glass-btn text-xs font-semibold cursor-pointer"
                >
                  {isJa ? '検索フィルターをリセット' : 'Reset Search Filters'}
                </button>
              </div>
            ) : (
              filteredMessages.map((m) => {
                const isUser = m.sender === 'user';
                const showJson = Boolean(jsonOpenIds[m.id]);
                const previewable = !isUser ? extractHtmlOrSvgBlock(m.text) : null;
                return (
                  <div
                    key={m.id}
                    className={`flex gap-3 ${
                      isUser ? 'max-w-2xl ml-auto justify-end' : 'max-w-4xl mr-auto justify-start'
                    }`}
                  >
                    {!isUser && (
                      <div
                        className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                          m.isError
                            ? 'bg-rose-500/15 border-rose-400/40 text-rose-400'
                            : isLight
                            ? 'bg-white/80 border-slate-900/10 text-sky-700'
                            : 'bg-white/10 border-white/15 text-sky-300'
                        }`}
                      >
                        <Icon name={m.isError ? 'AlertCircle' : m.genUiSpec ? 'Sparkles' : 'Bot'} size={15} />
                      </div>
                    )}

                    <div
                      className={`rounded-2xl px-4 py-3 text-sm leading-relaxed flex-1 min-w-0 ${
                        isUser
                          ? isLight
                            ? 'bg-sky-500 text-white font-medium shadow-md flex-initial'
                            : 'bg-sky-500/30 border border-sky-400/35 text-white font-medium flex-initial'
                          : m.isError
                          ? 'border border-rose-500/40 bg-rose-500/10 text-rose-300 space-y-2'
                          : 'os-glass-card space-y-2.5'
                      }`}
                    >
                      {/* Collapsible Thinking Accordion when reasoning was returned */}
                      {!isUser && m.thinking && (
                        <details className="rounded-xl bg-black/25 border border-white/10 px-3 py-2 text-xs">
                          <summary className="cursor-pointer font-semibold text-sky-300 flex items-center gap-1.5 select-none">
                            <span>
                              Thinking
                              {typeof m.thinkingMs === 'number'
                                ? `（${(m.thinkingMs / 1000).toFixed(1)}秒）`
                                : ''}
                            </span>
                          </summary>
                          <div className="mt-2 pt-2 border-t border-white/10 whitespace-pre-wrap text-[11.5px] opacity-80 font-mono select-text">
                            {m.thinking}
                          </div>
                        </details>
                      )}

                      {!isUser && m.fallbackNotice && (
                        <div className="text-[11px] px-2.5 py-1.5 rounded-lg bg-amber-500/12 border border-amber-400/25 text-amber-200">
                          {m.fallbackNotice}
                        </div>
                      )}

                      <div className="whitespace-pre-wrap select-text break-words">
                        {highlightMatchedText(m.text, searchQuery)}
                      </div>

                      {/* Manual route failure quick recovery */}
                      {m.isError && modelSelection !== 'auto' && (
                        <button
                          type="button"
                          onClick={() => setModelSelection('auto')}
                          className="px-3 py-1 rounded-xl bg-sky-500/25 hover:bg-sky-500/40 border border-sky-400/40 text-xs font-semibold text-sky-100 cursor-pointer"
                        >
                          {isJa ? '自動フォールバックに戻す' : 'Switch back to Auto Fallback'}
                        </button>
                      )}

                      {/* HTML / SVG Live Preview trigger */}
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
                                reloadNonce: 0,
                              });
                            }}
                            className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/40 text-cyan-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                          >
                            <Icon name="Eye" size={13} />
                            <span>
                              {isJa
                                ? `${previewable.kind.toUpperCase()} ライブプレビューを開く`
                                : `Open ${previewable.kind.toUpperCase()} Live Preview`}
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
                            className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs flex items-center gap-1 cursor-pointer"
                          >
                            <Icon name="Copy" size={12} />
                            <span>{isJa ? 'コピー' : 'Copy'}</span>
                          </button>
                        </div>
                      )}

                      {!isUser && m.genUiSpec && (
                        <div className="pt-1 space-y-2.5">
                          {showJson ? (
                            <pre className="rounded-xl bg-black/60 border border-white/10 p-3 text-[11px] font-mono text-cyan-200 overflow-x-auto select-text">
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

                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-current/10 text-[10.5px] opacity-65">
                            <span className="font-mono">json-render</span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setJsonOpenIds((prev) => ({
                                    ...prev,
                                    [m.id]: !prev[m.id],
                                  }))
                                }
                                className="hover:opacity-100 underline cursor-pointer"
                              >
                                {showJson ? 'UI' : 'JSON'}
                              </button>
                              {m.sourcePrompt && (
                                <button
                                  type="button"
                                  disabled={isThinking}
                                  onClick={() => void handleSend(m.sourcePrompt)}
                                  className="hover:opacity-100 underline cursor-pointer disabled:opacity-40"
                                >
                                  {isJa ? '再生成' : 'Regenerate'}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Message Footer: Route + Model Badge + Timestamp */}
                      <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[10px] opacity-60 font-mono">
                        <span>
                          {!isUser && m.routeLabel
                            ? `${isJa ? '経路' : 'Route'}: ${m.routeLabel}${m.modelName ? ` · ${m.modelName}` : ''}`
                            : ''}
                        </span>
                        <span>{formatTime(m.timestamp)}</span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}

            {/* On-demand Puter.js Login Card (shown ONLY when Puter was selected or reached after earlier tiers failed) */}
            {puterLoginPrompt && (
              <div className="max-w-2xl rounded-2xl border border-sky-400/35 bg-sky-500/10 p-3.5 text-xs space-y-2">
                <div className="font-bold text-sky-200">
                  {isJa ? 'Puter.js アカウントログイン案内' : 'Puter.js Account Sign-In'}
                </div>
                <p className="opacity-85 leading-relaxed">
                  {isJa
                    ? 'Puter.js 経路を利用するには Puter アカウントへのログインが必要です。ログイン後にメッセージをもう一度送信してください。'
                    : 'Puter.js requires signing in to your Puter account. After signing in, resend your message.'}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={puterSigningIn}
                    onClick={() => void handlePuterSignInClick()}
                    className="px-3.5 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-semibold cursor-pointer disabled:opacity-50"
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
                    className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 cursor-pointer"
                  >
                    {isJa ? '閉じる' : 'Dismiss'}
                  </button>
                </div>
              </div>
            )}

            {/* Live Streaming & Progress Indicator */}
            {isThinking && (
              <div className="flex gap-3 max-w-4xl">
                <div
                  className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
                    isLight ? 'bg-white/80 border-slate-900/10 text-sky-700' : 'bg-white/10 border-white/15 text-sky-300'
                  }`}
                >
                  <Icon name={genUiEnabled ? 'Sparkles' : 'Bot'} size={15} />
                </div>
                <div className="px-4 py-3 rounded-2xl os-glass-card flex-1 min-w-0 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
                      <span className="font-medium">
                        {statusEvent?.detail || (isJa ? '最適なAI経路へ接続中...' : 'Connecting to AI route...')}
                      </span>
                    </div>
                    {statusEvent?.label && (
                      <span className="font-mono text-[10px] opacity-65">{statusEvent.label}</span>
                    )}
                  </div>

                  {typeof statusEvent?.progress === 'number' && (
                    <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-cyan-400 transition-all duration-300"
                        style={{ width: `${Math.max(4, Math.min(100, statusEvent.progress))}%` }}
                      />
                    </div>
                  )}

                  {streamingThinking && (
                    <div className="rounded-xl bg-black/25 border border-white/10 p-2.5 text-[11px] font-mono opacity-75 whitespace-pre-wrap">
                      {streamingThinking}
                    </div>
                  )}

                  {streamingText && (
                    <div className="text-sm leading-relaxed whitespace-pre-wrap select-text">
                      {streamingText}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Sandboxed Right Split Panel: HTML / SVG Live Preview (allow-scripts ONLY, no allow-same-origin) */}
        {previewPanel && (
          <div
            className={`w-full md:w-[44%] lg:w-[46%] shrink-0 flex flex-col min-h-0 absolute md:static inset-0 z-30 ${
              isLight ? 'bg-slate-50 text-slate-900' : 'bg-[#090e1a] text-white'
            }`}
          >
            <div className="px-3.5 py-2 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Icon name="Code2" size={14} className="text-cyan-400 shrink-0" />
                <span className="text-xs font-bold truncate">
                  {previewPanel.kind.toUpperCase()} {isJa ? 'ライブプレビュー (Sandbox)' : 'Live Preview (Sandbox)'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setPreviewPanel((prev) => (prev ? { ...prev, reloadNonce: prev.reloadNonce + 1 } : null))
                  }
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
                  title={isJa ? '再読み込み' : 'Reload'}
                >
                  <Icon name="RefreshCw" size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(previewPanel.code).catch(() => {});
                    addNotification({
                      title: 'AI Preview',
                      message: isJa ? 'コードをコピーしました' : 'Code copied',
                    });
                  }}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
                  title={isJa ? 'コードをコピー' : 'Copy Code'}
                >
                  <Icon name="Copy" size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewPanel(null)}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-rose-500/35 cursor-pointer"
                  title={isJa ? 'プレビューを閉じる' : 'Close Preview'}
                >
                  <Icon name="X" size={12} />
                </button>
              </div>
            </div>
            <iframe
              key={`${previewPanel.messageId}-${previewPanel.reloadNonce}`}
              title="AI HTML/SVG Live Preview"
              sandbox="allow-scripts"
              srcDoc={previewPanel.srcDoc}
              className="flex-1 w-full h-full border-0 bg-[#0b101d]"
            />
          </div>
        )}
      </div>

      {/* Input Composer */}
      <div className="mx-3 mb-2.5 mt-1 os-floating-glass-bar rounded-[18px] p-2.5 shrink-0 z-20">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="flex items-center gap-2 max-w-4xl mx-auto"
        >
          <div
            className={`flex-1 flex items-center gap-2.5 rounded-2xl px-4 py-2 border transition focus-within:border-sky-400/80 ${
              isLight
                ? 'bg-white/90 border-slate-900/20 shadow-inner'
                : 'bg-slate-950/70 border-white/22 shadow-inner'
            }`}
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                genUiEnabled
                  ? isJa
                    ? '作りたいUIや質問を入力（GenUI失敗時は通常AI経路へ自動切替）...'
                    : 'Describe UI or ask anything (auto-falls back to standard AI)...'
                  : isJa
                  ? '質問、HTML/SVG作成、コード相談などを入力...'
                  : 'Ask a question, generate HTML/SVG, or request code...'
              }
              className={`flex-1 bg-transparent text-sm outline-none ${
                isLight ? 'text-slate-900 placeholder-slate-500' : 'text-white placeholder-slate-300/75'
              }`}
            />
          </div>

          <button
            type="submit"
            disabled={!input.trim() || isThinking}
            className="h-10 px-5 rounded-2xl bg-sky-500 hover:bg-sky-400 text-white font-semibold text-xs flex items-center gap-1.5 disabled:opacity-55 cursor-pointer transition-colors shrink-0 shadow-sm"
          >
            <Icon name="Send" size={14} />
            <span>{isJa ? '送信' : 'Send'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
