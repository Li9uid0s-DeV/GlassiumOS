// -------------------------------------------------------------------------
// GlassiumOS am-lyrics-Style Lyrics Source Footer & 3-Way Sync Mode Switcher
// Matches the clean minimalist typography from the user's screenshots:
//   Source <lrc.red | Apple | LRCLIB>  [⇅ Switch]
//   Songwriters <names>
//   Glassium Music v6.0.0 • Syllable Sync / Line Sync
// -------------------------------------------------------------------------

import React, { useState } from 'react';
import { ArrowUpDown, Check, ChevronDown, Loader2 } from 'lucide-react';
import type {
  LyricsGranularity,
  LyricsSourceId,
  LyricsSyncEngineMode,
  NativeLyricsProviderId,
} from './multiSourceLyricsService';
import { NATIVE_PROVIDER_META } from './multiSourceLyricsService';

export interface LyricsSyncModeSwitcherProps {
  mode: LyricsSyncEngineMode;
  onChangeMode: (mode: LyricsSyncEngineMode) => void;
  isDark?: boolean;
  isJa: boolean;
  compact?: boolean;
}

export const LyricsSyncModeSwitcher: React.FC<LyricsSyncModeSwitcherProps> = ({
  mode,
  onChangeMode,
  isDark = true,
  isJa,
  compact = false,
}) => {
  const options: Array<{ id: LyricsSyncEngineMode; labelJa: string; labelEn: string }> = [
    { id: 'am-lyrics', labelJa: 'am-lyrics', labelEn: 'am-lyrics' },
    { id: 'native-multi', labelJa: compact ? '多ソース' : 'ネイティブ音節', labelEn: compact ? 'Multi' : 'Native Multi' },
    { id: 'classic-lrclib', labelJa: compact ? '元(LRCLIB)' : '元の方式', labelEn: compact ? 'Classic' : 'Classic' },
  ];

  return (
    <div
      role="tablist"
      aria-label={isJa ? '歌詞同期方式の切り替え' : 'Lyrics sync mode'}
      className={`inline-flex items-center p-0.5 rounded-lg border ${
        isDark
          ? 'bg-white/[0.06] border-white/[0.10]'
          : 'bg-slate-900/[0.05] border-slate-900/[0.10]'
      }`}
    >
      {options.map((opt) => {
        const active = mode === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChangeMode(opt.id)}
            className={`px-2 py-1 rounded-md text-[10.5px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              active
                ? isDark
                  ? 'bg-white text-zinc-950 shadow-xs'
                  : 'bg-slate-900 text-white shadow-xs'
                : isDark
                ? 'text-white/65 hover:text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {isJa ? opt.labelJa : opt.labelEn}
          </button>
        );
      })}
    </div>
  );
};

export interface MusicLyricsSourceFooterProps {
  sourceId: LyricsSourceId;
  sourceLabel: string;
  granularity: LyricsGranularity;
  songWriters?: string[];
  availableProviders: NativeLyricsProviderId[];
  isSwitching?: boolean;
  isDark?: boolean;
  isJa: boolean;
  showCreditLine?: boolean;
  onCycleSwitch?: () => void;
  onSelectProvider?: (provider: NativeLyricsProviderId) => void;
  onSwitchToAmLyrics?: () => void;
}

export const MusicLyricsSourceFooter: React.FC<MusicLyricsSourceFooterProps> = ({
  sourceId,
  sourceLabel,
  granularity,
  songWriters = [],
  availableProviders,
  isSwitching = false,
  isDark = true,
  isJa,
  showCreditLine = true,
  onCycleSwitch,
  onSelectProvider,
  onSwitchToAmLyrics,
}) => {
  const [pickerOpen, setPickerOpen] = useState(false);

  const labelClass = isDark ? 'text-white/55 font-bold' : 'text-slate-900/65 font-bold';
  const valueClass = isDark ? 'text-white/40 font-normal' : 'text-slate-700/70 font-normal';
  const btnClass = isDark
    ? 'bg-white/[0.08] hover:bg-white/[0.15] border-white/[0.10] text-white/65 hover:text-white/90'
    : 'bg-slate-900/[0.06] hover:bg-slate-900/[0.12] border-slate-900/[0.10] text-slate-700 hover:text-slate-950';

  const granularityLabel =
    granularity === 'word'
      ? isJa
        ? '音節同期'
        : 'Syllable Sync'
      : granularity === 'line'
      ? isJa
        ? '行同期'
        : 'Line Sync'
      : isJa
      ? '非同期'
      : 'Plain';

  const canSwitch = Boolean(onCycleSwitch && availableProviders.length > 0);

  return (
    <div className="pt-8 pb-4 px-2 space-y-1.5 text-left select-none">
      {/* Row 1: Source <name> [⇅ Switch] — exact layout matching user screenshots */}
      <div className="relative flex flex-wrap items-center gap-2.5 text-[15px] leading-snug">
        <span className={labelClass}>Source</span>
        <span className={valueClass}>{sourceLabel || 'LRCLIB'}</span>

        {canSwitch && (
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              disabled={isSwitching}
              onClick={() => {
                setPickerOpen(false);
                onCycleSwitch?.();
              }}
              title={
                isJa
                  ? '次の歌詞ソース（同期データ含む）へ切り替え'
                  : 'Switch to next lyrics source'
              }
              className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg border text-[11.5px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${btnClass}`}
            >
              {isSwitching ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <ArrowUpDown size={12} strokeWidth={2.1} />
              )}
              <span>Switch</span>
            </button>

            {onSelectProvider && (
              <button
                type="button"
                disabled={isSwitching}
                onClick={() => setPickerOpen((v) => !v)}
                title={isJa ? 'ソース一覧から直接選択' : 'Choose source directly'}
                aria-label={isJa ? 'ソース一覧を開く' : 'Open source picker'}
                className={`inline-flex items-center justify-center w-7 h-7 rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${btnClass}`}
              >
                <ChevronDown
                  size={13}
                  className={`transition-transform ${pickerOpen ? 'rotate-180' : ''}`}
                />
              </button>
            )}
          </div>
        )}

        {/* Optional direct source picker dropdown */}
        {pickerOpen && onSelectProvider && (
          <div
            className={`absolute left-0 bottom-9 z-30 w-56 rounded-xl border p-1.5 shadow-2xl backdrop-blur-2xl space-y-0.5 text-xs ${
              isDark
                ? 'bg-zinc-950/95 border-white/15 text-white'
                : 'bg-white/96 border-slate-900/12 text-slate-900'
            }`}
          >
            <div
              className={`px-2 py-1 text-[10px] font-semibold uppercase tracking-wider ${
                isDark ? 'text-white/45' : 'text-slate-500'
              }`}
            >
              {isJa ? '歌詞ソースを選択' : 'Select Lyrics Source'}
            </div>
            {availableProviders.map((provId) => {
              const meta = NATIVE_PROVIDER_META[provId];
              const isCurrent = sourceId === provId;
              return (
                <button
                  key={provId}
                  type="button"
                  onClick={() => {
                    setPickerOpen(false);
                    onSelectProvider(provId);
                  }}
                  className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                    isCurrent
                      ? isDark
                        ? 'bg-white/14 text-white font-semibold'
                        : 'bg-slate-900/10 text-slate-950 font-semibold'
                      : isDark
                      ? 'hover:bg-white/[0.08] text-white/80'
                      : 'hover:bg-slate-900/[0.06] text-slate-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{meta.label}</div>
                    <div
                      className={`text-[10px] truncate ${
                        isDark ? 'text-white/45' : 'text-slate-500'
                      }`}
                    >
                      {provId === 'lrclib'
                        ? isJa
                          ? '行同期 (安定)'
                          : 'Line Sync'
                        : isJa
                        ? '音節同期'
                        : 'Syllable Sync'}
                    </div>
                  </div>
                  {isCurrent && <Check size={13} className="shrink-0" />}
                </button>
              );
            })}
            {onSwitchToAmLyrics && (
              <div
                className={`pt-1 mt-1 border-t ${
                  isDark ? 'border-white/10' : 'border-slate-900/10'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setPickerOpen(false);
                    onSwitchToAmLyrics();
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-lg text-left text-[11px] font-semibold transition-colors cursor-pointer ${
                    isDark
                      ? 'text-sky-300 hover:bg-sky-400/15'
                      : 'text-sky-700 hover:bg-sky-500/10'
                  }`}
                >
                  {isJa
                    ? 'am-lyrics エンジンで開く (Spicy含む)'
                    : 'Open in am-lyrics engine (incl. Spicy)'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Row 2: Songwriters (only when available, matching screenshots 1 & 4 vs 2 & 3) */}
      {songWriters.length > 0 && (
        <div className="flex flex-wrap items-baseline gap-2 text-[14.5px] leading-snug">
          <span className={labelClass}>Songwriters</span>
          <span className={valueClass}>{songWriters.join(', ')}</span>
        </div>
      )}

      {/* Row 3: Subtle Glassium Music credit line */}
      {showCreditLine && (
        <div className={`text-[13.5px] leading-snug flex flex-wrap items-center gap-1.5 ${valueClass}`}>
          <span className={labelClass}>Glassium Music</span>
          <span>v6.0.0</span>
          <span>•</span>
          <span>{granularityLabel}</span>
        </div>
      )}
    </div>
  );
};
