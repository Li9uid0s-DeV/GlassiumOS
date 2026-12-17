import React, { createContext, useContext, useMemo, useState } from 'react';
import { defineRegistry, JSONUIProvider, Renderer } from '@json-render/react';
import { Icon } from '../Icon';
import {
  glasispectGenUICatalog,
  normalizeGenUISpec,
  type GenUIActionEvent,
  type GenUISpec,
} from './catalog';

interface GenUIBridgeValue {
  isLight: boolean;
  onAction?: (event: GenUIActionEvent) => void;
  activeTrackKey?: string | null;
}

const GenUIBridgeContext = createContext<GenUIBridgeValue>({
  isLight: false,
});

function useGenUIBridge() {
  return useContext(GenUIBridgeContext);
}

const ChecklistView: React.FC<{
  title?: string;
  items: Array<{ id: string; label: string; checked?: boolean }>;
}> = ({ title, items }) => {
  const { isLight } = useGenUIBridge();
  const safeItems = Array.isArray(items) ? items : [];
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const item of safeItems) {
      initial[item.id] = Boolean(item.checked);
    }
    return initial;
  });

  const completedCount = safeItems.filter((it) => Boolean(checkedMap[it.id])).length;

  return (
    <div
      className={`rounded-xl border p-3.5 ${
        isLight
          ? 'bg-white border-slate-200/90 text-slate-900'
          : 'bg-slate-900/90 border-white/10 text-slate-100'
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <span className="text-[12px] font-semibold tracking-tight">
          {title || 'Checklist'}
        </span>
        <span className="text-[11px] font-mono tabular-nums opacity-60">
          {completedCount} / {safeItems.length}
        </span>
      </div>
      <div className="space-y-1.5">
        {safeItems.map((item) => {
          const isChecked = Boolean(checkedMap[item.id]);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() =>
                setCheckedMap((prev) => ({
                  ...prev,
                  [item.id]: !prev[item.id],
                }))
              }
              className={`w-full flex items-start gap-2.5 text-left px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                isLight ? 'hover:bg-slate-100' : 'hover:bg-white/[0.06]'
              }`}
            >
              <span
                className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border shrink-0 transition ${
                  isChecked
                    ? 'bg-cyan-500 border-cyan-500 text-slate-950'
                    : isLight
                    ? 'border-slate-300 bg-white'
                    : 'border-white/25 bg-white/[0.03]'
                }`}
              >
                {isChecked && <Icon name="Check" size={11} />}
              </span>
              <span
                className={`text-[12px] leading-snug ${
                  isChecked ? 'line-through opacity-50' : ''
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

const CodeSnippetView: React.FC<{
  language: string;
  code: string;
  caption?: string;
}> = ({ language, code, caption }) => {
  const { isLight } = useGenUIBridge();
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard?.writeText(code || '').catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div
      className={`rounded-xl border overflow-hidden ${
        isLight ? 'bg-slate-950 border-slate-300 text-slate-100' : 'bg-[#090d16] border-white/10 text-slate-100'
      }`}
    >
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/10 bg-white/[0.03]">
        <span className="text-[11px] font-mono text-cyan-300/90">
          {language || 'code'}
          {caption ? ` · ${caption}` : ''}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="text-[11px] text-white/70 hover:text-white flex items-center gap-1 cursor-pointer transition"
        >
          <Icon name={copied ? 'Check' : 'Copy'} size={12} />
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3 text-[11.5px] leading-relaxed font-mono overflow-x-auto select-text">
        <code>{code}</code>
      </pre>
    </div>
  );
};

const TrackCardView: React.FC<{
  title: string;
  artist: string;
  album?: string;
  note?: string;
  durationSec?: number;
}> = ({ title, artist, album, note, durationSec }) => {
  const { isLight, onAction, activeTrackKey } = useGenUIBridge();
  const key = `${title}::${artist}`.toLowerCase();
  const isPlayingThis = activeTrackKey === key;

  const durFormatted =
    typeof durationSec === 'number' && durationSec > 0
      ? `${Math.floor(durationSec / 60)}:${String(Math.floor(durationSec % 60)).padStart(2, '0')}`
      : null;

  return (
    <div
      className={`group rounded-xl border p-3 flex items-center gap-3 transition ${
        isPlayingThis
          ? isLight
            ? 'bg-cyan-50/90 border-cyan-400/70 text-slate-900'
            : 'bg-cyan-500/12 border-cyan-400/50 text-white'
          : isLight
          ? 'bg-white border-slate-200/90 hover:border-cyan-400/60 text-slate-900'
          : 'bg-slate-900/90 border-white/10 hover:border-cyan-400/40 text-slate-100'
      }`}
    >
      <button
        type="button"
        onClick={() =>
          onAction?.({
            actionType: 'play_track',
            payload: title,
            secondaryPayload: artist,
            album,
            durationSec,
          })
        }
        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition cursor-pointer ${
          isPlayingThis
            ? 'bg-cyan-500 text-slate-950 shadow-sm'
            : isLight
            ? 'bg-slate-900 text-white group-hover:bg-cyan-600'
            : 'bg-white/10 text-cyan-300 group-hover:bg-cyan-500 group-hover:text-slate-950'
        }`}
        title={`Play official track: ${title} — ${artist}`}
      >
        <Icon name={isPlayingThis ? 'Volume2' : 'Play'} size={16} />
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[13px] font-semibold tracking-tight truncate">
            {title}
          </div>
          {durFormatted && (
            <span className="text-[11px] font-mono tabular-nums opacity-55 shrink-0">
              {durFormatted}
            </span>
          )}
        </div>
        <div className="text-[11.5px] opacity-70 truncate">
          {artist}
          {album ? ` · ${album}` : ''}
        </div>
        {note && (
          <div className="text-[11px] opacity-55 mt-0.5 line-clamp-2 leading-snug">
            {note}
          </div>
        )}
      </div>
    </div>
  );
};

const { registry: glasispectGenUIRegistry } = defineRegistry(glasispectGenUICatalog, {
  components: {
    Stack: ({ props, children }) => {
      const gapClass =
        props.gap === 'sm' ? 'gap-2' : props.gap === 'lg' ? 'gap-4' : 'gap-3';
      const dirClass =
        props.direction === 'horizontal' ? 'flex-row flex-wrap items-center' : 'flex-col';
      return <div className={`flex ${dirClass} ${gapClass}`}>{children}</div>;
    },

    Grid: ({ props, children }) => {
      const colsClass =
        props.columns === 3
          ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
          : 'grid-cols-1 sm:grid-cols-2';
      const gapClass = props.gap === 'sm' ? 'gap-2' : 'gap-3';
      return <div className={`grid ${colsClass} ${gapClass}`}>{children}</div>;
    },

    SectionCard: ({ props, children }) => {
      const { isLight } = useGenUIBridge();
      return (
        <section
          className={`rounded-2xl border p-4 space-y-3 ${
            isLight
              ? 'bg-white/95 border-slate-200/90 text-slate-900 shadow-sm'
              : 'bg-[#101624]/95 border-white/10 text-slate-100 shadow-[0_8px_24px_rgba(0,0,0,0.28)]'
          }`}
        >
          <header className="space-y-0.5">
            <h4 className="text-[13.5px] font-bold tracking-tight leading-snug">
              {props.title}
            </h4>
            {props.subtitle && (
              <p className="text-[11.5px] opacity-60 leading-snug">{props.subtitle}</p>
            )}
          </header>
          <div className="space-y-3">{children}</div>
        </section>
      );
    },

    TextBlock: ({ props }) => {
      const emphasisClass =
        props.emphasis === 'lead'
          ? 'text-[13.5px] font-medium leading-relaxed'
          : props.emphasis === 'muted'
          ? 'text-[11.5px] opacity-65 leading-relaxed'
          : 'text-[12.5px] leading-relaxed';
      return <p className={`${emphasisClass} whitespace-pre-wrap`}>{props.text}</p>;
    },

    MetricTile: ({ props }) => {
      const { isLight } = useGenUIBridge();
      const toneColor =
        props.tone === 'positive'
          ? isLight
            ? 'text-emerald-700'
            : 'text-emerald-400'
          : props.tone === 'warning'
          ? isLight
            ? 'text-amber-700'
            : 'text-amber-400'
          : isLight
          ? 'text-slate-900'
          : 'text-white';
      return (
        <div
          className={`rounded-xl border p-3.5 ${
            isLight
              ? 'bg-slate-50/90 border-slate-200/90 text-slate-900'
              : 'bg-slate-900/85 border-white/10 text-slate-100'
          }`}
        >
          <div className="text-[11px] font-medium opacity-60 truncate">{props.label}</div>
          <div className={`text-[20px] font-bold tracking-tight tabular-nums mt-1 ${toneColor}`}>
            {props.value}
          </div>
          {props.detail && (
            <div className="text-[11px] opacity-60 mt-1 leading-snug">{props.detail}</div>
          )}
        </div>
      );
    },

    BarChart: ({ props }) => {
      const { isLight } = useGenUIBridge();
      const items = Array.isArray(props.items) ? props.items.slice(0, 6) : [];
      const maxVal = Math.max(1, ...items.map((it) => Math.abs(Number(it.value) || 0)));

      return (
        <div
          className={`rounded-xl border p-3.5 space-y-2.5 ${
            isLight
              ? 'bg-white border-slate-200/90 text-slate-900'
              : 'bg-slate-900/90 border-white/10 text-slate-100'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold tracking-tight">{props.title}</span>
            {props.unit && (
              <span className="text-[11px] opacity-55 font-mono">{props.unit}</span>
            )}
          </div>
          <div className="space-y-2">
            {items.map((item, idx) => {
              const num = Number(item.value) || 0;
              const pct = Math.max(4, Math.min(100, (Math.abs(num) / maxVal) * 100));
              return (
                <div key={`${item.label}-${idx}`} className="space-y-1">
                  <div className="flex items-center justify-between text-[11.5px] gap-2">
                    <span className="truncate opacity-85">{item.label}</span>
                    <span className="font-mono tabular-nums font-semibold shrink-0">
                      {num}
                      {props.unit ? ` ${props.unit}` : ''}
                    </span>
                  </div>
                  <div
                    className={`h-2 rounded-full overflow-hidden ${
                      isLight ? 'bg-slate-200' : 'bg-white/10'
                    }`}
                  >
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-blue-500 transition-all duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    },

    DataTable: ({ props }) => {
      const { isLight } = useGenUIBridge();
      const headers = Array.isArray(props.headers) ? props.headers : [];
      const rows = Array.isArray(props.rows) ? props.rows : [];
      return (
        <div
          className={`rounded-xl border overflow-x-auto ${
            isLight ? 'bg-white border-slate-200/90' : 'bg-slate-900/90 border-white/10'
          }`}
        >
          <table className="w-full text-left border-collapse text-[12px]">
            <thead>
              <tr
                className={
                  isLight
                    ? 'border-b border-slate-200 bg-slate-50 text-slate-600'
                    : 'border-b border-white/10 bg-white/[0.03] text-slate-300'
                }
              >
                {headers.map((h, i) => (
                  <th key={`${h}-${i}`} className="px-3 py-2 font-semibold whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className={isLight ? 'divide-y divide-slate-100' : 'divide-y divide-white/[0.06]'}>
              {rows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className={isLight ? 'hover:bg-slate-50/70' : 'hover:bg-white/[0.03]'}
                >
                  {(Array.isArray(row) ? row : []).map((cell, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 tabular-nums leading-snug">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    },

    Timeline: ({ props }) => {
      const { isLight } = useGenUIBridge();
      const items = Array.isArray(props.items) ? props.items : [];
      return (
        <div className="space-y-2.5 pl-1">
          {items.map((item, idx) => (
            <div key={`${item.step}-${idx}`} className="flex gap-3">
              <div className="flex flex-col items-center shrink-0">
                <div className="w-2.5 h-2.5 rounded-full bg-cyan-500 mt-1.5" />
                {idx < items.length - 1 && (
                  <div
                    className={`w-px flex-1 mt-1 ${
                      isLight ? 'bg-slate-200' : 'bg-white/12'
                    }`}
                  />
                )}
              </div>
              <div className="pb-2 min-w-0 flex-1">
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-[11px] font-mono tabular-nums text-cyan-500 font-semibold">
                    {item.step}
                  </span>
                  <span className="text-[12.5px] font-semibold">{item.title}</span>
                </div>
                <p className="text-[11.5px] opacity-65 mt-0.5 leading-snug">{item.detail}</p>
              </div>
            </div>
          ))}
        </div>
      );
    },

    Checklist: ({ props }) => (
      <ChecklistView title={props.title} items={props.items || []} />
    ),

    Callout: ({ props }) => {
      const { isLight } = useGenUIBridge();
      const accentBorder =
        props.tone === 'success'
          ? 'border-l-emerald-500'
          : props.tone === 'warning'
          ? 'border-l-amber-500'
          : 'border-l-cyan-500';
      return (
        <div
          className={`rounded-xl border border-l-[3px] ${accentBorder} px-3.5 py-2.5 ${
            isLight
              ? 'bg-slate-50 border-slate-200 text-slate-900'
              : 'bg-white/[0.04] border-white/10 text-slate-100'
          }`}
        >
          <div className="text-[12px] font-semibold">{props.title}</div>
          <div className="text-[11.5px] opacity-75 mt-0.5 leading-relaxed">{props.body}</div>
        </div>
      );
    },

    CodeSnippet: ({ props }) => (
      <CodeSnippetView
        language={props.language}
        code={props.code}
        caption={props.caption}
      />
    ),

    TrackCard: ({ props }) => (
      <TrackCardView
        title={props.title}
        artist={props.artist}
        album={props.album}
        note={props.note}
        durationSec={props.durationSec}
      />
    ),

    ActionButton: ({ props }) => {
      const { isLight, onAction } = useGenUIBridge();
      const isPrimary = props.variant === 'primary';
      return (
        <button
          type="button"
          onClick={() =>
            onAction?.({
              actionType: props.actionType,
              payload: props.payload,
              secondaryPayload: props.secondaryPayload,
            })
          }
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[12px] font-semibold transition cursor-pointer ${
            isPrimary
              ? 'bg-cyan-500 hover:bg-cyan-400 text-slate-950 shadow-sm'
              : isLight
              ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200'
              : 'bg-white/[0.07] hover:bg-white/[0.13] text-slate-100 border border-white/12'
          }`}
        >
          <Icon
            name={
              props.actionType === 'play_track'
                ? 'Play'
                : props.actionType === 'open_app'
                ? 'AppWindow'
                : props.actionType === 'set_theme'
                ? 'Sun'
                : props.actionType === 'copy_text'
                ? 'Copy'
                : 'Sparkles'
            }
            size={13}
          />
          <span>{props.label}</span>
        </button>
      );
    },

    Divider: () => {
      const { isLight } = useGenUIBridge();
      return (
        <hr className={isLight ? 'border-slate-200' : 'border-white/10'} />
      );
    },
  },
});

export interface GlasispectGenUIRendererProps {
  spec: GenUISpec | null;
  isLight?: boolean;
  onAction?: (event: GenUIActionEvent) => void;
  activeTrackKey?: string | null;
  loading?: boolean;
}

export const GlasispectGenUIRenderer: React.FC<GlasispectGenUIRendererProps> = ({
  spec,
  isLight = false,
  onAction,
  activeTrackKey = null,
  loading = false,
}) => {
  const safeSpec = useMemo(() => normalizeGenUISpec(spec), [spec]);

  if (!safeSpec) return null;

  return (
    <GenUIBridgeContext.Provider value={{ isLight, onAction, activeTrackKey }}>
      <JSONUIProvider registry={glasispectGenUIRegistry}>
        <div className="w-full space-y-3">
          <Renderer
            spec={safeSpec}
            registry={glasispectGenUIRegistry}
            loading={loading}
          />
        </div>
      </JSONUIProvider>
    </GenUIBridgeContext.Provider>
  );
};
