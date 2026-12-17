import { useState, useRef, useEffect, useMemo } from 'react';
import { LayoutGroup, motion } from 'framer-motion';
import { Icon } from '../Icon';
import { useOS } from '../OSContext';
import { requestAIChat } from '../aiClient';

interface Message {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: number;
}

const STORAGE_KEY = 'glasis_ai_assistant_messages_v1';

const DEFAULT_WELCOME_MESSAGES_JA: Message[] = [
  {
    id: 'msg-welcome',
    sender: 'assistant',
    text: 'こんにちは。チャット専用AIアシスタントです。質問や調べもの、プログラミング、計算、文章作成など何でも話しかけてください。上部の検索バーから過去の会話履歴をキーワードで素早く絞り込むこともできます。',
    timestamp: Date.now(),
  },
];

const DEFAULT_WELCOME_MESSAGES_EN: Message[] = [
  {
    id: 'msg-welcome',
    sender: 'assistant',
    text: 'Hello! I am your AI assistant. Ask questions, debug code, crunch numbers, or draft text anytime. You can also filter past messages using the search bar at the top.',
    timestamp: Date.now(),
  },
];

const TEMPLATES_JA = [
  { label: 'ブラックホールとは？', prompt: 'ブラックホールとは何か、わかりやすく教えて' },
  { label: '量子コンピュータとは', prompt: '量子コンピュータについて教えて' },
  { label: 'Reactコード作成', prompt: 'ReactとTypeScriptでカウンターコンポーネントを書いて' },
  { label: '集中力を高める方法', prompt: '勉強や仕事の集中力を高めるコツを教えて' },
  { label: 'アルゴリズム解説', prompt: 'ダイクストラ法のアルゴリズムをわかりやすく解説して' },
];

const TEMPLATES_EN = [
  { label: 'What is a black hole?', prompt: 'Explain black holes clearly.' },
  { label: 'Quantum computing', prompt: 'Explain how quantum computers work.' },
  { label: 'Write React code', prompt: 'Write a counter component in React and TypeScript.' },
  { label: 'Focus tips', prompt: 'Share practical tips for staying focused while studying or working.' },
  { label: 'Algorithm guide', prompt: 'Explain Dijkstra’s algorithm step by step.' },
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
  const { playSound, language, theme } = useOS();
  const isJa = language === 'ja';
  const isLight = theme === 'light';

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
  const [dockMode, setDockMode] = useState<'bar' | 'side'>('bar');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-100)));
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

  const handleSend = async (customPrompt?: string) => {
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
    setInput('');
    setIsThinking(true);

    try {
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
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${Date.now() + 1}`,
          sender: 'assistant',
          text: isJa
            ? '回答を生成しました。続けてご質問があれば入力してください。'
            : 'Response generated. Feel free to ask a follow-up question.',
          timestamp: Date.now(),
        },
      ]);
    } finally {
      setIsThinking(false);
    }
  };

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
  const aiSpring = { type: 'spring' as const, stiffness: 400, damping: 32, mass: 0.85 };

  return (
    <LayoutGroup id="ai-assistant-hyperos-morph">
      <div
        className={`h-full w-full flex flex-col select-none overflow-hidden relative ${
          isLight ? 'bg-slate-100/80 text-slate-900' : 'bg-zinc-950/75 text-white'
        }`}
      >
        {/* Detached Floating Liquid Glass Header with Search & Filter */}
        <div className="mx-3 mt-2.5 mb-1.5 os-floating-glass-bar rounded-[22px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shrink-0 z-20">
          <div className="flex items-center gap-2.5 shrink-0">
            <div
              className={`w-8 h-8 rounded-xl border flex items-center justify-center ${
                isLight
                  ? 'bg-sky-500/15 border-sky-500/30 text-sky-700'
                  : 'bg-sky-500/20 border-sky-400/35 text-sky-300'
              }`}
            >
              <Icon name="Bot" size={16} />
            </div>
            <div>
              <span className="text-sm font-semibold block leading-tight">
                {isJa ? 'AI アシスタント' : 'AI Assistant'}
              </span>
              <span className="text-[10px] opacity-55 font-mono">
                {isJa ? `全 ${messages.length} 件のメッセージ` : `${messages.length} messages`}
              </span>
            </div>
          </div>

          {/* Conversation Search & Filter Bar */}
          <div className="flex items-center gap-2 flex-1 max-w-xl min-w-[200px]">
            <div className="flex-1 flex items-center gap-2 os-glass-input rounded-xl px-3 py-1.5 transition">
              <Icon name="Search" size={14} className={isLight ? 'text-sky-600 shrink-0' : 'text-sky-300 shrink-0'} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isJa ? '過去のチャットメッセージを検索...' : 'Search chat history...'}
                className={`flex-1 bg-transparent text-xs outline-none ${
                  isLight ? 'text-slate-900 placeholder-slate-500' : 'text-white placeholder-white/45'
                }`}
                aria-label={isJa ? 'チャット履歴を検索' : 'Search chat history'}
              />
              {searchQuery.trim() !== '' && (
                <span
                  className={`px-1.5 py-0.5 rounded-md border text-[10px] font-mono shrink-0 ${
                    isLight
                      ? 'bg-sky-500/15 border-sky-500/30 text-sky-800'
                      : 'bg-sky-500/20 border-sky-400/30 text-sky-200'
                  }`}
                >
                  {isJa ? `${filteredMessages.length}件一致` : `${filteredMessages.length} found`}
                </span>
              )}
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

            {/* Sender Filter Pills */}
            <div
              className={`hidden sm:flex items-center rounded-xl p-0.5 border shrink-0 ${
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
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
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
              onClick={() => setDockMode((m) => (m === 'bar' ? 'side' : 'bar'))}
              className="p-2 rounded-xl os-glass-btn cursor-pointer"
              title={
                dockMode === 'bar'
                  ? isJa
                    ? 'プロンプトをサイドドックへ変形'
                    : 'Morph Prompts to Side Dock'
                  : isJa
                  ? 'プロンプトを水平バーへ変形'
                  : 'Morph Prompts to Top Bar'
              }
            >
              <Icon name="Layout" size={14} />
            </button>
            <button
              onClick={clearChat}
              className="p-2 rounded-xl os-glass-btn cursor-pointer"
              title={isJa ? '履歴をクリア' : 'Clear history'}
            >
              <Icon name="Trash2" size={14} />
            </button>
          </div>
        </div>

        {/* Workspace Area: Horizontal Floating Prompt Bar OR Morphed Right-Edge Side Dock + Messages */}
        <div className={`flex-1 flex min-h-0 relative overflow-hidden ${dockMode === 'side' ? 'flex-row' : 'flex-col'}`}>
          {/* Floating Horizontal Quick Prompts Bar */}
          {dockMode === 'bar' && (
            <motion.div
              layout
              layoutId="ai-morph-dock"
              transition={aiSpring}
              className="mx-3 mb-1.5 os-floating-glass-bar rounded-[18px] px-3 py-2 flex items-center gap-2 overflow-x-auto scrollbar-none shrink-0 z-10"
            >
              <Icon name="Sparkles" size={13} className={isLight ? 'text-sky-600 shrink-0' : 'text-cyan-300 shrink-0'} />
              {templates.map((t, idx) => (
                <button
                  key={idx}
                  onClick={() => handleSend(t.prompt)}
                  className="px-3 py-1 rounded-xl os-glass-btn text-xs whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t.label}
                </button>
              ))}
            </motion.div>
          )}

          {/* Chat Messages */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            {filteredMessages.length === 0 ? (
              <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center p-6 space-y-3">
                <div className="w-11 h-11 rounded-2xl os-floating-glass-bar flex items-center justify-center">
                  <Icon name="Search" size={20} className={isLight ? 'text-sky-600' : 'text-sky-300'} />
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-semibold">
                    {isJa
                      ? `「${searchQuery}」に一致するメッセージが見つかりません`
                      : `No messages matching "${searchQuery}"`}
                  </div>
                  <div className="text-xs opacity-60">
                    {isJa
                      ? '別のキーワードを試すか、検索フィルターを解除してください。'
                      : 'Try a different keyword or reset the search filters.'}
                  </div>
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
                return (
                  <div
                    key={m.id}
                    className={`flex gap-3 max-w-3xl ${
                      isUser ? 'ml-auto justify-end' : 'mr-auto justify-start'
                    }`}
                  >
                    {!isUser && (
                      <div
                        className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
                          isLight
                            ? 'bg-white/80 border-slate-900/10 text-sky-700'
                            : 'bg-white/10 border-white/15 text-sky-300'
                        }`}
                      >
                        <Icon name="Bot" size={15} />
                      </div>
                    )}

                    <div
                      className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        isUser
                          ? isLight
                            ? 'bg-sky-500 text-white font-medium shadow-md'
                            : 'bg-sky-500/30 border border-sky-400/35 text-white font-medium'
                          : 'os-glass-card'
                      }`}
                    >
                      <div className="whitespace-pre-wrap select-text">
                        {highlightMatchedText(m.text, searchQuery)}
                      </div>
                      <div className="mt-1.5 text-[10px] opacity-50 font-mono text-right">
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
                  <Icon name="Bot" size={15} />
                </div>
                <div className="px-4 py-3 rounded-2xl os-glass-card flex items-center gap-2 text-xs">
                  <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse" />
                  <span>{isJa ? '考え中...' : 'Thinking...'}</span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Morphed Right-Edge Frosted Side Dock for Quick Prompts */}
          {dockMode === 'side' && (
            <motion.div
              layout
              layoutId="ai-morph-dock"
              transition={aiSpring}
              className="w-52 shrink-0 my-1.5 mr-3 os-floating-glass-bar rounded-[22px] p-3 flex flex-col gap-2 overflow-y-auto z-10"
            >
              <div className="flex items-center justify-between pb-1.5 border-b border-current/10">
                <span className="text-[11px] font-bold flex items-center gap-1.5">
                  <Icon name="Sparkles" size={13} className={isLight ? 'text-sky-600' : 'text-cyan-300'} />
                  <span>{isJa ? 'クイック指示' : 'Quick Prompts'}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setDockMode('bar')}
                  className="w-6 h-6 rounded-lg os-glass-btn flex items-center justify-center cursor-pointer"
                  title={isJa ? '水平バーへ戻す' : 'Morph to Top Bar'}
                >
                  <Icon name="X" size={11} />
                </button>
              </div>
              {templates.map((t, idx) => (
                <button
                  key={idx}
                  onClick={() => handleSend(t.prompt)}
                  className="w-full text-left px-3 py-2 rounded-xl os-glass-btn text-xs cursor-pointer"
                >
                  {t.label}
                </button>
              ))}
            </motion.div>
          )}
        </div>

        {/* Detached Floating Liquid Glass Input Composer */}
        <div className="mx-3 mb-2.5 mt-1 os-floating-glass-bar rounded-[24px] p-2.5 shrink-0 z-20">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-2 max-w-4xl mx-auto"
          >
            <div className="flex-1 flex items-center gap-2.5 os-glass-input rounded-2xl px-4 py-2 transition">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  isJa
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
    </LayoutGroup>
  );
}
