import React, { useCallback, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useOS } from '../OSContext';
import { Icon } from '../Icon';
import { AppId } from '../types';
import { globalAudio } from '../globalAudioManager';
import { buildOfficialPlayUrl, type MonochromeTrack } from '../proxyService';
import { requestGenerativeUI, type GenUIActionEvent, type GenUISpec } from './catalog';
import { GlasispectGenUIRenderer } from './registry';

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

interface DesktopGenSession {
  prompt: string;
  summary: string;
  spec: GenUISpec;
  model: string;
  createdAt: number;
}

const SESSION_STORAGE_KEY = 'glassium_glasispect_genui_desktop_v1';

export const GlasispectGenUIDesktopSurface: React.FC = () => {
  const {
    uiStyle,
    theme,
    language,
    openApp,
    setTheme,
    addNotification,
    playSound,
    windows,
  } = useOS();

  const isJa = language === 'ja';
  const isLight = theme === 'light';
  const isActive = uiStyle === 'glasispect-genui';

  const [prompt, setPrompt] = useState('');
  const [expanded, setExpanded] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showJson, setShowJson] = useState(false);
  const [activeTrackKey, setActiveTrackKey] = useState<string | null>(null);
  const [session, setSession] = useState<DesktopGenSession | null>(() => {
    try {
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as DesktopGenSession;
        if (parsed?.spec?.root && parsed?.spec?.elements) return parsed;
      }
    } catch {
      // ignore
    }
    return null;
  });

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

  const runPrompt = useCallback(
    async (text: string, mode: 'desktop' | 'music' = 'desktop') => {
      const clean = text.trim();
      if (!clean || loading) return;
      playSound('click');
      setLoading(true);
      setErrorMsg(null);
      setExpanded(true);

      try {
        const openTitles = windows
          .filter((w) => !w.closed && !w.minimized)
          .map((w) => w.title)
          .slice(0, 6)
          .join(', ');
        const contextStr = `Theme=${theme}; OpenWindows=${openTitles || 'none'}; UI=Glasispect UI Generative (1st Gen base)`;

        const res = await requestGenerativeUI({
          prompt: clean,
          mode,
          language: isJa ? 'ja' : 'en',
          context: contextStr,
        });

        const nextSession: DesktopGenSession = {
          prompt: clean,
          summary: res.summary,
          spec: res.spec,
          model: res.model,
          createdAt: Date.now(),
        };
        setSession(nextSession);
        setPrompt('');
        try {
          localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(nextSession));
        } catch {
          // ignore quota
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : isJa
            ? 'Generative UI の生成に失敗しました。'
            : 'Failed to generate UI.'
        );
      } finally {
        setLoading(false);
      }
    },
    [loading, playSound, windows, theme, isJa]
  );

  const handleAction = useCallback(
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
          title: 'Glasispect UI: Generative',
          message: isJa ? 'クリップボードにコピーしました' : 'Copied to clipboard',
          icon: 'Copy',
        });
        return;
      }
      if (ev.actionType === 'run_prompt') {
        void runPrompt(ev.payload, 'desktop');
        return;
      }
      if (ev.actionType === 'play_track') {
        const title = ev.payload.trim();
        const artist = (ev.secondaryPayload || '').trim();
        if (!title) return;
        const trackId = `genui-official-${encodeURIComponent(`${title}-${artist}`).slice(0, 48)}`;
        const track: MonochromeTrack = {
          id: trackId,
          title,
          artist: artist || 'Official Artist',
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
            artist: artist || 'Official Artist',
            duration: ev.durationSec || 215,
          }),
        };
        void globalAudio.playTrack(track, 0);
        addNotification({
          title: 'Glassium Groove · Tidal Proxy',
          message: isJa
            ? `公式音源を再生: ${title} — ${artist || 'Official'}`
            : `Streaming official track: ${title} — ${artist || 'Official'}`,
          icon: 'Music',
          appId: 'synth',
        });
      }
    },
    [playSound, openApp, setTheme, addNotification, isJa, runPrompt]
  );

  if (!isActive) return null;

  const quickPresets = isJa
    ? [
        {
          label: '集中ワークスペース',
          mode: 'desktop' as const,
          prompt:
            '今日の作業を効率化するための集中ワークスペースUIを作って。タスクチェックリスト、時間配分タイムライン、ブラウザ・メモ・音楽アプリを開くアクションボタンを含めて。',
        },
        {
          label: '夜作業の公式BGM選曲',
          mode: 'music' as const,
          prompt:
            '深夜のコーディングやデザイン作業に合う有名な公式J-Pop/シティポップの名曲を5曲選んで、クリックでTidal公式再生できるボードを作って。',
        },
        {
          label: '技術スタック比較表',
          mode: 'desktop' as const,
          prompt:
            'TypeScript と Rust と Go の比較ダッシュボードを作って。評価バーチャート、比較テーブル、簡単なサンプルコードを含めて。',
        },
        {
          label: 'OSクイック操作盤',
          mode: 'desktop' as const,
          prompt:
            'GlassiumOS 6 の主要アプリ（設定・音楽・ブラウザ・ターミナル・AI）とダーク/ライト切替をすぐ操作できるクリーンなコントロールUIを作って。',
        },
      ]
    : [
        {
          label: 'Focus Workspace',
          mode: 'desktop' as const,
          prompt:
            'Build a clean focus workspace UI with a practical task checklist, a 3-step session timeline, and action buttons to open Browser, Notepad, and Music.',
        },
        {
          label: 'Late-Night Official Mix',
          mode: 'music' as const,
          prompt:
            'Curate 5 iconic official studio tracks for late-night coding and focus with a mood profile bar chart and clickable TrackCards.',
        },
        {
          label: 'Tech Stack Compare',
          mode: 'desktop' as const,
          prompt:
            'Create a concise comparison dashboard for TypeScript, Rust, and Go with a bar chart, comparison table, and short code snippet.',
        },
        {
          label: 'OS Quick Controls',
          mode: 'desktop' as const,
          prompt:
            'Create a clean GlassiumOS 6 quick control surface with ActionButtons to open Settings, Music, Browser, Terminal, and toggle dark or light theme.',
        },
      ];

  return (
    <div
      className="fixed inset-y-12 left-20 right-6 z-[18] pointer-events-none flex flex-col items-center justify-start gap-3"
      aria-label="Glasispect UI Generative Desktop Surface"
    >
      {/* Frosted Liquid Glass Command Bar (1st-Gen Glasispect aesthetic: frosted bar + solid canvas) */}
      <div
        className={`pointer-events-auto w-full max-w-3xl rounded-2xl border backdrop-blur-2xl px-3 py-2.5 transition-all shadow-[0_16px_42px_rgba(0,0,0,0.34)] ${
          isLight
            ? 'bg-white/75 border-slate-900/12 text-slate-900'
            : 'bg-slate-950/65 border-white/15 text-white'
        }`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runPrompt(prompt, 'desktop');
          }}
          className="flex items-center gap-2.5"
        >
          <div className="w-8 h-8 rounded-xl bg-cyan-500/20 border border-cyan-400/35 text-cyan-400 flex items-center justify-center shrink-0">
            <Icon name="Sparkles" size={16} />
          </div>

          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={
              isJa
                ? 'Glasispect Generative UI — 作りたい画面・比較表・公式BGM選曲を入力...'
                : 'Glasispect Generative UI — Describe any dashboard, checklist, or official music mix...'
            }
            className={`flex-1 bg-transparent text-[13px] outline-none ${
              isLight ? 'placeholder:text-slate-500' : 'placeholder:text-white/45'
            }`}
          />

          <button
            type="submit"
            disabled={loading || !prompt.trim()}
            className="px-3.5 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-[12px] font-bold transition cursor-pointer shrink-0 flex items-center gap-1.5"
          >
            <Icon name={loading ? 'Loader2' : 'ArrowUp'} size={13} className={loading ? 'animate-spin' : ''} />
            <span>{loading ? (isJa ? '生成中' : 'Building') : isJa ? '生成' : 'Generate'}</span>
          </button>

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            title={expanded ? (isJa ? 'キャンバスを折りたたむ' : 'Collapse canvas') : isJa ? 'キャンバスを展開' : 'Expand canvas'}
            className={`w-8 h-8 rounded-xl flex items-center justify-center transition cursor-pointer shrink-0 ${
              isLight ? 'hover:bg-slate-900/10 text-slate-700' : 'hover:bg-white/10 text-white/75'
            }`}
          >
            <Icon name={expanded ? 'ChevronUp' : 'ChevronDown'} size={16} />
          </button>
        </form>

        {/* Clean unboxed quick prompt bar */}
        <div className="mt-2 pt-2 border-t border-current/10 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            {quickPresets.map((preset) => (
              <button
                key={preset.label}
                type="button"
                disabled={loading}
                onClick={() => void runPrompt(preset.prompt, preset.mode)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                  isLight
                    ? 'bg-slate-900/[0.06] hover:bg-slate-900/[0.12] text-slate-800'
                    : 'bg-white/[0.07] hover:bg-white/[0.14] text-white/85'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <span className="text-[10.5px] opacity-55 font-mono">
            Glasispect 1st Gen · json-render
          </span>
        </div>
      </div>

      {/* Expandable Crisp Solid Generative Canvas (1st-Gen Glasispect solid readability) */}
      <AnimatePresence>
        {expanded && (session || loading || errorMsg) && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.99 }}
            transition={{ duration: 0.2 }}
            className={`pointer-events-auto w-full max-w-3xl max-h-[calc(100vh-195px)] flex flex-col rounded-[18px] border overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.42)] ${
              isLight
                ? 'bg-[#f8fafc] border-slate-200 text-slate-900'
                : 'bg-[#0c111d] border-white/12 text-slate-100'
            }`}
          >
            {/* Solid Window-Matched Header */}
            <div
              className={`px-4 py-2.5 border-b flex items-center justify-between gap-3 shrink-0 ${
                isLight ? 'bg-white border-slate-200/90' : 'bg-[#111827] border-white/10'
              }`}
            >
              <div className="min-w-0">
                <div className="text-[12.5px] font-bold tracking-tight truncate">
                  {session?.prompt || (isJa ? 'Generative UI キャンバス' : 'Generative UI Canvas')}
                </div>
                {session?.summary && (
                  <div className="text-[11px] opacity-65 truncate mt-0.5">
                    {session.summary}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {session && (
                  <button
                    type="button"
                    onClick={() => setShowJson((prev) => !prev)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-mono transition cursor-pointer ${
                      showJson
                        ? 'bg-cyan-500/20 text-cyan-400'
                        : isLight
                        ? 'hover:bg-slate-100 text-slate-600'
                        : 'hover:bg-white/10 text-white/65'
                    }`}
                  >
                    JSON
                  </button>
                )}
                {session && (
                  <button
                    type="button"
                    onClick={() => {
                      setSession(null);
                      setShowJson(false);
                      localStorage.removeItem(SESSION_STORAGE_KEY);
                    }}
                    className={`px-2 py-1 rounded-lg text-[11px] transition cursor-pointer ${
                      isLight
                        ? 'hover:bg-slate-100 text-slate-600'
                        : 'hover:bg-white/10 text-white/65'
                    }`}
                  >
                    {isJa ? 'クリア' : 'Clear'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openApp('ai')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer ${
                    isLight
                      ? 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                      : 'bg-white/[0.08] hover:bg-white/[0.14] text-white/90'
                  }`}
                >
                  {isJa ? 'AIアプリで開く' : 'Open AI App'}
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="p-4 overflow-y-auto space-y-3 select-text">
              {errorMsg && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-[12px] text-rose-400 flex items-center justify-between gap-2">
                  <span>{errorMsg}</span>
                  <button
                    type="button"
                    onClick={() => setErrorMsg(null)}
                    className="text-xs underline cursor-pointer shrink-0"
                  >
                    {isJa ? '閉じる' : 'Dismiss'}
                  </button>
                </div>
              )}

              {loading && (
                <div className="py-10 flex flex-col items-center justify-center gap-2.5 opacity-75">
                  <Icon name="Loader2" size={22} className="animate-spin text-cyan-400" />
                  <div className="text-[12px] font-medium">
                    {isJa
                      ? 'json-render 仕様を生成してインタラクティブUIを構築中...'
                      : 'Synthesizing declarative json-render UI spec...'}
                  </div>
                </div>
              )}

              {!loading && session && showJson && (
                <pre
                  className={`rounded-xl border p-3 text-[11px] font-mono overflow-x-auto ${
                    isLight
                      ? 'bg-slate-950 text-cyan-200 border-slate-300'
                      : 'bg-black/60 text-cyan-200 border-white/10'
                  }`}
                >
                  {JSON.stringify(session.spec, null, 2)}
                </pre>
              )}

              {!loading && session && !showJson && (
                <GlasispectGenUIRenderer
                  spec={session.spec}
                  isLight={isLight}
                  onAction={handleAction}
                  activeTrackKey={activeTrackKey}
                />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
