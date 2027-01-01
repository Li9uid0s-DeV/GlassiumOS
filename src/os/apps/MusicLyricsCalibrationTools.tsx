import React, { useEffect, useMemo, useState } from 'react';
import { Check, Crosshair, RotateCcw, Save, Undo2, X } from 'lucide-react';
import type { LyricLine } from '../proxyService';
import type {
  TrackLinearCalibration,
  TrackLinearCalibrationPoint,
} from './monochromeLyricsEngine';

function formatClockDecimal(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

export interface TwoPointCalibrationBannerProps {
  active: boolean;
  point1: TrackLinearCalibrationPoint | null;
  errorMsg: string | null;
  savedCalibration: TrackLinearCalibration | null;
  isDark?: boolean;
  isJa: boolean;
  onCancel: () => void;
  onResetSaved: () => void;
}

export const TwoPointCalibrationBanner: React.FC<TwoPointCalibrationBannerProps> = ({
  active,
  point1,
  errorMsg,
  savedCalibration,
  isDark = true,
  isJa,
  onCancel,
  onResetSaved,
}) => {
  if (!active && !savedCalibration) return null;

  const surface = isDark
    ? 'bg-sky-500/15 border-sky-400/35 text-sky-100'
    : 'bg-sky-50 border-sky-300 text-sky-950';

  if (!active && savedCalibration) {
    return (
      <div
        className={`mb-3 px-3 py-2 rounded-xl border text-[11.5px] flex flex-wrap items-center justify-between gap-2 ${
          isDark
            ? 'bg-emerald-500/12 border-emerald-400/30 text-emerald-100'
            : 'bg-emerald-50 border-emerald-300 text-emerald-950'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Crosshair size={13} className="shrink-0" />
          <span className="font-mono tabular-nums truncate">
            {isJa ? '2点線形補正適用中' : '2-Point Sync Active'}: a={savedCalibration.a.toFixed(4)}{' '}
            / b={savedCalibration.b >= 0 ? '+' : ''}
            {savedCalibration.b.toFixed(2)}s
          </span>
        </div>
        <button
          type="button"
          onClick={onResetSaved}
          className="px-2 py-0.5 rounded-md bg-white/10 hover:bg-white/20 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
        >
          <RotateCcw size={11} />
          <span>{isJa ? '解除' : 'Reset'}</span>
        </button>
      </div>
    );
  }

  return (
    <div className={`mb-3 px-3.5 py-2.5 rounded-xl border text-xs space-y-1.5 ${surface}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold">
          <Crosshair size={14} className="shrink-0" />
          <span>
            {!point1
              ? isJa
                ? '2点タップ線形補正 (1/2): 曲の前半で今歌っている行をタップ'
                : '2-Point Calibration (1/2): Tap the currently sung line in the first half'
              : isJa
              ? '2点タップ線形補正 (2/2): 後半で今歌っている行をタップ'
              : '2-Point Calibration (2/2): Tap the currently sung line later in the song'}
          </span>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label={isJa ? 'キャンセル' : 'Cancel'}
          className="p-1 rounded-md hover:bg-white/15 cursor-pointer shrink-0"
        >
          <X size={14} />
        </button>
      </div>
      {point1 && (
        <div className="text-[11px] opacity-80 font-mono tabular-nums">
          {isJa
            ? `1点目記録済み: 歌詞 ${formatClockDecimal(point1.lyricTime)} ↔ 再生 ${formatClockDecimal(point1.audioTime)}`
            : `Point 1 captured: lyric ${formatClockDecimal(point1.lyricTime)} ↔ audio ${formatClockDecimal(point1.audioTime)}`}
        </div>
      )}
      {errorMsg && <div className="text-[11px] text-amber-300 font-semibold">{errorMsg}</div>}
    </div>
  );
};

export interface PlainTapSyncRecorderCardProps {
  sourceLines: Array<{ text: string }>;
  getLiveAudioTime: () => number;
  isDark?: boolean;
  isJa: boolean;
  onSave: (syncedLines: LyricLine[]) => void;
  onClose: () => void;
}

export const PlainTapSyncRecorderCard: React.FC<PlainTapSyncRecorderCardProps> = ({
  sourceLines,
  getLiveAudioTime,
  isDark = true,
  isJa,
  onSave,
  onClose,
}) => {
  const cleanLines = useMemo(
    () => sourceLines.map((l) => l.text.trim()).filter((t) => t.length > 0),
    [sourceLines]
  );
  const [stamped, setStamped] = useState<Array<{ time: number; text: string }>>([]);
  const [liveSec, setLiveSec] = useState<number>(() => getLiveAudioTime());

  useEffect(() => {
    const id = window.setInterval(() => {
      setLiveSec(getLiveAudioTime());
    }, 100);
    return () => window.clearInterval(id);
  }, [getLiveAudioTime]);

  const cursor = stamped.length;
  const isComplete = cursor >= cleanLines.length;
  const currentText = cleanLines[cursor] || '';
  const nextText = cleanLines[cursor + 1] || '';

  const handleStamp = () => {
    if (isComplete || !currentText) return;
    const rawT = Math.max(0, getLiveAudioTime());
    const prevT = stamped.length > 0 ? stamped[stamped.length - 1].time : -0.1;
    const safeT = Math.max(prevT + 0.05, Math.round(rawT * 100) / 100);
    setStamped((prev) => [...prev, { time: safeT, text: currentText }]);
  };

  const handleUndo = () => {
    setStamped((prev) => prev.slice(0, -1));
  };

  const handleReset = () => {
    setStamped([]);
  };

  const handleCommit = () => {
    if (stamped.length < 2) return;
    const finalLines: LyricLine[] = stamped.map((item) => ({
      time: item.time,
      text: item.text,
      isUnsynced: false,
    }));
    onSave(finalLines);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        handleStamp();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const cardSurface = isDark
    ? 'bg-zinc-950/90 border-white/15 text-white'
    : 'bg-white border-slate-300 text-slate-900 shadow-lg';

  return (
    <div className={`mb-4 rounded-2xl border p-4 space-y-3 ${cardSurface}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-bold tracking-tight">
            {isJa ? 'タップ記録モード（同期LRC作成）' : 'Tap-to-Sync LRC Recorder'}
          </div>
          <div className="text-[11px] opacity-65 font-mono tabular-nums">
            {stamped.length} / {cleanLines.length} {isJa ? '行記録済み' : 'lines stamped'} ·{' '}
            {formatClockDecimal(liveSec)}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={isJa ? '閉じる' : 'Close'}
          className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer shrink-0"
        >
          <X size={15} />
        </button>
      </div>

      {/* Active Line to Stamp */}
      <div
        className={`rounded-xl px-3.5 py-3 border space-y-1 ${
          isDark ? 'bg-white/[0.06] border-white/10' : 'bg-slate-50 border-slate-200'
        }`}
      >
        {isComplete ? (
          <div className="flex items-center gap-2 text-emerald-400 text-sm font-bold">
            <Check size={16} />
            <span>
              {isJa
                ? '全行のタイムスタンプ記録が完了しました！保存して適用してください。'
                : 'All lines stamped! Save to apply synchronized lyrics.'}
            </span>
          </div>
        ) : (
          <>
            <div className="text-[10.5px] opacity-55 font-medium">
              {isJa ? '次に歌い出す行（Enter または下のボタンで刻印）' : 'Next line to stamp (Enter or tap button)'}
            </div>
            <div className="text-base sm:text-lg font-extrabold leading-snug">{currentText}</div>
            {nextText && (
              <div className="text-xs opacity-50 truncate pt-0.5">
                {isJa ? '次: ' : 'Next: '}
                {nextText}
              </div>
            )}
          </>
        )}
      </div>

      {/* Primary Stamp & Utility Controls */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={isComplete}
          onClick={handleStamp}
          className={`flex-1 min-w-[160px] h-10 px-4 rounded-xl text-xs font-bold transition cursor-pointer ${
            isComplete
              ? 'bg-white/10 opacity-40 cursor-not-allowed'
              : 'bg-white text-zinc-950 hover:bg-white/90 active:scale-[0.98] shadow-md'
          }`}
        >
          {isJa
            ? `この行を今刻印 (${formatClockDecimal(liveSec)})`
            : `Stamp Line Now (${formatClockDecimal(liveSec)})`}
        </button>

        <button
          type="button"
          disabled={stamped.length === 0}
          onClick={handleUndo}
          title={isJa ? '1行戻す' : 'Undo last stamp'}
          className="h-10 px-3 rounded-xl bg-white/10 hover:bg-white/18 disabled:opacity-35 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
        >
          <Undo2 size={13} />
          <span>{isJa ? '戻す' : 'Undo'}</span>
        </button>

        <button
          type="button"
          disabled={stamped.length === 0}
          onClick={handleReset}
          title={isJa ? 'やり直す' : 'Restart'}
          className="h-10 px-3 rounded-xl bg-white/10 hover:bg-white/18 disabled:opacity-35 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
        >
          <RotateCcw size={13} />
        </button>

        <button
          type="button"
          disabled={stamped.length < 2}
          onClick={handleCommit}
          className="h-10 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-35 text-zinc-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Save size={13} />
          <span>{isJa ? '保存して適用' : 'Save & Apply'}</span>
        </button>
      </div>
    </div>
  );
};
