import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { Icon } from '../Icon';
import { useOS } from '../OSContext';
import { requestAIChat } from '../aiClient';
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
}

const STORAGE_KEY = 'glasis_ai_assistant_messages_v2';
const GENUI_PREF_KEY = 'glasis_ai_genui_enabled_v1';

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

const DEFAULT_WELCOME_MESSAGES_JA: Message[] = [
  {
    id: 'msg-welcome',
    sender: 'assistant',
    text: 'こんにちは。Generative UI（vercel-labs/json-render）対応のAIアシスタントです。上部の「Generative UI」をONにすると、比較表・グラフ・チェックリスト・OS操作ボタン・Tidal公式楽曲カードなどのインタラクティブUIを自動生成します。',
    timestamp: Date.now(),
  },
];

const DEFAULT_WELCOME_MESSAGES_EN: Message[] = [
  {
    id: 'msg-welcome',
    sender: 'assistant',
    text: 'Hello! I am your Generative UI AI Assistant powered by vercel-labs/json-render. With Generative UI enabled, I synthesize live tables, charts, interactive checklists, OS action buttons, and clickable official Tidal music cards.',
    timestamp: Date.now(),
  },
];

const TEMPLATES_JA = [
  {
    label: '技術比較ダッシュボード',
    prompt: 'TypeScript・Rust・Go を比較するダッシュボードを作って。バーチャート、比較表、短いコード例を含めて。',
  },
  {
    label: '集中タスク設計',
    prompt: '2時間のディープワーク用のタイムラインと、完了チェックできるタスクリスト、音楽・メモを開くアクションボタンを作って。',
  },
  {
    label: '公式BGMキュレーション',
    prompt: '夜作業に集中できる有名な公式J-Pop・シティポップを5曲選び、クリックでTidal公式再生できるカード一覧を作って。',
  },
  {
    label: 'アルゴリズム図解',
    prompt: 'ダイクストラ法のステップタイムライン、計算量比較表、TypeScriptの簡潔な実装コードを生成して。',
  },
  {
    label: 'OSコントロール盤',
    prompt: 'GlassiumOS 6 の設定・音楽・ブラウザ・ターミナル起動とテーマ切替ができるコントロールUIを作って。',
  },
];

const TEMPLATES_EN = [
  {
    label: 'Tech Comparison',
    prompt: 'Build a comparison dashboard for TypeScript, Rust, and Go with a bar chart, table, and concise code snippet.',
  },
  {
    label: 'Focus Session',
    prompt: 'Create a 2-hour deep-work timeline, interactive checklist, and buttons to open Music and Notepad.',
  },
  {
    label: 'Official Music Mix',
    prompt: 'Curate 5 iconic official studio tracks for late-night focus as clickable TrackCards for Tidal Proxy playback.',
  },
  {
    label: 'Algorithm Guide',
    prompt: 'Generate a step timeline, complexity comparison table, and clean TypeScript snippet for Dijkstra’s algorithm.',
  },
  {
    label: 'OS Control Panel',
    prompt: 'Create a quick GlassiumOS 6 control panel with buttons to open Settings, Music, Browser, Terminal, and switch themes.',
  },
];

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

  const [genUiEnabled, setGenUiEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(GENUI_PREF_KEY);
      if (saved === 'false') return false;
      if (saved === 'true') return true;
    } catch {
      // ignore
    }
    return true;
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

  const [input, setInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [senderFilter, setSenderFilter] = useState<'all' | 'user' | 'assistant'>('all');
  const [isThinking, setIsThinking] = useState(false);
  const [jsonOpenIds, setJsonOpenIds] = useState<Record<string, boolean>>({});
  const [activeTrackKey, setActiveTrackKey] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(GENUI_PREF_KEY, String(genUiEnabled));
    } catch {
      // ignore
    }
  }, [genUiEnabled]);

  useEffect(() => {
    if (uiStyle === 'glasispect-genui') {
      setGenUiEnabled(true);
    }
  }, [uiStyle]);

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
  }, [messages, isThinking, searchQuery]);

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return messages.filter((m) => {
      if (senderFilter !== 'all' && m.sender !== senderFilter) return false;
      if (!q) return true;
      return m.text.toLowerCase().includes(q);
    });
  }, [messages, searchQuery, senderFilter]);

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

      setMessages((prev) => [...prev, userMsg]);
      if (!customPrompt) setInput('');
      setIsThinking(true);

      try {
        if (genUiEnabled) {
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
            sourcePrompt: textToSend,
          };
          setMessages((prev) => [...prev, assistantMsg]);
        } else {
          const storedKey =
            localStorage.getItem('gemini_api_key') ||
            localStorage.getItem('glassium_ai_key') ||
            undefined;
          const data = await requestAIChat({
            message: textToSend,
            apiKey: storedKey,
          });

          const assistantMsg: Message = {
            id: `msg-${Date.now() + 1}`,
            sender: 'assistant',
            text: data.reply || (isJa ? '応答を取得しました。' : 'Response received.'),
            timestamp: Date.now(),
          };
          setMessages((prev) => [...prev, assistantMsg]);
        }
      } catch (err) {
        const errMsg =
          err instanceof Error
            ? err.message
            : isJa
            ? 'AI サーバーからの応答取得に失敗しました。'
            : 'Failed to get a response from the AI service.';
        setMessages((prev) => [
          ...prev,
          {
            id: `msg-${Date.now() + 1}`,
            sender: 'assistant',
            text: errMsg,
            timestamp: Date.now(),
            isError: true,
          },
        ]);
      } finally {
        setIsThinking(false);
      }
    },
    [genUiEnabled, input, isJa, isThinking, playSound, theme, uiStyle]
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
          title: 'AI Assistant · GenUI',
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
      return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  const templates = isJa ? TEMPLATES_JA : TEMPLATES_EN;

  const { dockMode, setDockMode } = useWindowMorphDock({
    subtitle: isThinking
      ? isJa
        ? '生成中...'
        : 'Generating...'
      : genUiEnabled
      ? 'Generative UI · json-render'
      : isJa
      ? 'AI アシスタント'
      : 'AI Assistant',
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
      {/* Header with Generative UI Mode Switch & Search */}
      <div className="mx-3 mt-2.5 mb-1.5 os-floating-glass-bar rounded-[16px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shrink-0 z-20">
        <div className="flex items-center gap-2.5 shrink-0">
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
            <span className="text-[10px] opacity-55 font-mono">
              {genUiEnabled ? 'json-render · GenUI' : `${messages.length} msgs`}
            </span>
          </div>
        </div>

        {/* Conversation Search & Filter Bar */}
        <div className="flex items-center gap-2 flex-1 max-w-xl min-w-[180px]">
          <div className="flex-1 flex items-center gap-2 os-glass-input rounded-xl px-3 py-1.5 transition">
            <Icon name="Search" size={14} className={isLight ? 'text-sky-600 shrink-0' : 'text-sky-300 shrink-0'} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isJa ? '履歴を検索...' : 'Search history...'}
              className={`flex-1 bg-transparent text-xs outline-none ${
                isLight ? 'text-slate-900 placeholder-slate-500' : 'text-white placeholder-white/45'
              }`}
              aria-label={isJa ? 'チャット履歴を検索' : 'Search chat history'}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="opacity-60 hover:opacity-100 p-0.5 rounded transition cursor-pointer"
                title={isJa ? '検索をクリア' : 'Clear search'}
              >
                <Icon name="X" size={13} />
              </button>
            )}
          </div>

          <div
            className={`hidden md:flex items-center rounded-xl p-0.5 border shrink-0 ${
              isLight ? 'bg-slate-900/[0.06] border-slate-900/10' : 'bg-black/30 border-white/12'
            }`}
          >
            {(
              [
                { id: 'all', label: isJa ? 'すべて' : 'All' },
                { id: 'user', label: isJa ? '自分' : 'You' },
                { id: 'assistant', label: 'AI' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSenderFilter(f.id)}
                className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                  senderFilter === f.id
                    ? isLight
                      ? 'bg-white text-sky-800 font-semibold shadow-sm'
                      : 'bg-sky-500/30 text-sky-200 font-semibold'
                    : 'opacity-65 hover:opacity-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              playSound('click');
              setGenUiEnabled((prev) => !prev);
            }}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition cursor-pointer flex items-center gap-1.5 ${
              genUiEnabled
                ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-300'
                : isLight
                ? 'bg-slate-200/80 border-slate-300 text-slate-700'
                : 'bg-white/[0.06] border-white/15 text-white/70'
            }`}
            title={
              isJa
                ? 'vercel-labs/json-render による動的UI生成を切替'
                : 'Toggle vercel-labs/json-render Generative UI mode'
            }
          >
            <Icon name="Sparkles" size={12} />
            <span>GenUI {genUiEnabled ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={() => setDockMode(dockMode === 'pill' ? 'left' : 'pill')}
            className="p-2 rounded-xl os-glass-btn cursor-pointer"
            title={dockMode === 'pill' ? (isJa ? '左サイドドックへ展開' : 'Open Left Side Dock') : isJa ? '上部ピルへ戻す' : 'Return to Top Pill'}
          >
            <Icon name="PanelLeft" size={14} />
          </button>
          <button
            type="button"
            onClick={clearChat}
            className="p-2 rounded-xl os-glass-btn cursor-pointer"
            title={isJa ? '履歴をクリア' : 'Clear history'}
          >
            <Icon name="Trash2" size={14} />
          </button>
        </div>
      </div>

      {/* Workspace Area */}
      <div className="flex-1 flex flex-col min-h-0 relative overflow-hidden">
        <div className={`flex-1 overflow-y-auto px-5 py-4 space-y-4 ${dockMode === 'left' ? 'pl-16' : ''}`}>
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
                        ? 'border border-rose-500/40 bg-rose-500/10 text-rose-300'
                        : 'os-glass-card space-y-3'
                    }`}
                  >
                    <div className="whitespace-pre-wrap select-text">
                      {highlightMatchedText(m.text, searchQuery)}
                    </div>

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

                    <div className="mt-1 text-[10px] opacity-50 font-mono text-right">
                      {formatTime(m.timestamp)}
                    </div>
                  </div>
                </div>
              );
            })
          )}

          {isThinking && (
            <div className="flex gap-3 max-w-xl">
              <div
                className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
                  isLight ? 'bg-white/80 border-slate-900/10 text-sky-700' : 'bg-white/10 border-white/15 text-sky-300'
                }`}
              >
                <Icon name={genUiEnabled ? 'Sparkles' : 'Bot'} size={15} />
              </div>
              <div className="px-4 py-3 rounded-2xl os-glass-card flex items-center gap-2 text-xs">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
                <span>
                  {genUiEnabled
                    ? isJa
                      ? 'json-render でUIを構築中...'
                      : 'Synthesizing json-render UI...'
                    : isJa
                    ? '考え中...'
                    : 'Thinking...'}
                </span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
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
          <div className="flex-1 flex items-center gap-2.5 os-glass-input rounded-2xl px-4 py-2 transition">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                genUiEnabled
                  ? isJa
                    ? '作りたいダッシュボード・比較表・公式BGM選曲・チェックリストを入力...'
                    : 'Describe a dashboard, comparison table, checklist, or official music mix...'
                  : isJa
                  ? '質問、コード作成、計算、アイデア相談などを入力...'
                  : 'Ask a question, request code, calculate, or brainstorm...'
              }
              className={`flex-1 bg-transparent text-sm outline-none ${
                isLight ? 'text-slate-900 placeholder-slate-500' : 'text-white placeholder-white/45'
              }`}
            />
          </div>

          <button
            type="submit"
            disabled={!input.trim() || isThinking}
            className="h-10 px-5 rounded-2xl bg-sky-500 hover:bg-sky-400 text-white font-semibold text-xs flex items-center gap-1.5 disabled:opacity-40 cursor-pointer transition-colors shrink-0"
          >
            <Icon name="Send" size={14} />
            <span>{isJa ? '送信' : 'Send'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
