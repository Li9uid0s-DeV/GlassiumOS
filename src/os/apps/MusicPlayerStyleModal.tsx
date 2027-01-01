import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  FastForward,
  X,
} from 'lucide-react';
import { RoundedPlayPauseIcon, RoundedSkipIcon } from './MusicTransportIcons';
import type { MonochromeTrack } from '../proxyService';
import {
  type DiscSlideAmount,
  type DropTriggerMode,
  PLAYER_STYLE_CATALOG,
  type PlayerSpinSpeed,
  type PlayerStyleConfig,
  type PlayerStyleId,
} from './MusicPlayerStyleTypes';
import { MusicPhysicalMediaStage } from './MusicPhysicalMediaStage';

interface ArtworkPaletteLike {
  dominant: string;
  c1: string;
  c2: string;
  c3: string;
  accent?: string;
}

export interface MusicPlayerStyleModalProps {
  isOpen: boolean;
  onClose: () => void;
  track: MonochromeTrack | null;
  duration: number;
  isPlaying: boolean;
  palette: ArtworkPaletteLike;
  config: PlayerStyleConfig;
  onChangeConfig: (next: PlayerStyleConfig) => void;
  onTestEndTransition?: () => void;
  isJa: boolean;
  reducedMotion?: boolean;
}

export const MusicPlayerStyleModal: React.FC<MusicPlayerStyleModalProps> = ({
  isOpen,
  onClose,
  track,
  duration,
  isPlaying,
  palette,
  config,
  onChangeConfig,
  onTestEndTransition,
  isJa,
  reducedMotion = false,
}) => {
  const [viewMode, setViewMode] = useState<'grid' | 'detail'>('grid');
  const [focusedStyle, setFocusedStyle] = useState<PlayerStyleId>(config.style);
  const [previewPlaying, setPreviewPlaying] = useState<boolean>(true);
  const [appliedToastVisible, setAppliedToastVisible] = useState<boolean>(false);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (isOpen) {
      setViewMode('grid');
      setFocusedStyle(config.style);
      setPreviewPlaying(true);
      setAppliedToastVisible(false);
    }
  }, [isOpen, config.style]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (viewMode === 'detail') {
          setViewMode('grid');
        } else {
          onClose();
        }
        return;
      }
      if (viewMode === 'detail' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        const idx = PLAYER_STYLE_CATALOG.findIndex((s) => s.id === focusedStyle);
        const step = e.key === 'ArrowRight' ? 1 : -1;
        const nextIdx = (idx + step + PLAYER_STYLE_CATALOG.length) % PLAYER_STYLE_CATALOG.length;
        setFocusedStyle(PLAYER_STYLE_CATALOG[nextIdx].id);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, viewMode, focusedStyle, onClose]);

  if (!isOpen) return null;

  const focusedMeta =
    PLAYER_STYLE_CATALOG.find((s) => s.id === focusedStyle) || PLAYER_STYLE_CATALOG[0];
  const focusedIdx = PLAYER_STYLE_CATALOG.findIndex((s) => s.id === focusedStyle);

  const stepFocus = (delta: number) => {
    const nextIdx = (focusedIdx + delta + PLAYER_STYLE_CATALOG.length) % PLAYER_STYLE_CATALOG.length;
    setFocusedStyle(PLAYER_STYLE_CATALOG[nextIdx].id);
  };

  const applyFocusedStyle = (styleId: PlayerStyleId) => {
    onChangeConfig({ ...config, style: styleId });
    setAppliedToastVisible(true);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setAppliedToastVisible(false);
    }, 1500);
  };

  const canTestEnd = Boolean(track && duration > 4 && onTestEndTransition);
  const previewTitle = track?.title || 'Enjoy Music';
  const previewArtist = track?.artist || (isJa ? 'アーティスト' : 'Artist');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isJa ? 'プレーヤーのスタイル' : 'Player Style'}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      className="absolute inset-0 z-50 flex items-center justify-center bg-black/72 backdrop-blur-xl p-3 sm:p-6 animate-[fadeIn_160ms_ease-out]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-[780px] max-h-[90vh] rounded-[26px] border border-white/[0.12] bg-[#111217]/95 text-white shadow-[0_32px_90px_rgba(0,0,0,0.82)] flex flex-col overflow-hidden"
      >
        {/* Header Bar */}
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => (viewMode === 'detail' ? setViewMode('grid') : onClose())}
              aria-label={viewMode === 'detail' ? (isJa ? '一覧へ戻る' : 'Back to styles') : isJa ? '閉じる' : 'Close'}
              className="w-9 h-9 rounded-full hover:bg-white/[0.1] flex items-center justify-center text-white/75 hover:text-white transition cursor-pointer shrink-0"
            >
              <ChevronLeft size={20} />
            </button>
            <div className="min-w-0">
              <h2 className="text-[16px] sm:text-[17px] font-bold tracking-tight truncate">
                {viewMode === 'detail'
                  ? isJa
                    ? focusedMeta.labelJa
                    : focusedMeta.labelEn
                  : isJa
                  ? 'プレーヤーのスタイル'
                  : 'Player Style'}
              </h2>
              <p className="text-[11.5px] text-white/50 truncate">
                {viewMode === 'detail'
                  ? isJa
                    ? focusedMeta.subtitleJa
                    : focusedMeta.subtitleEn
                  : isJa
                  ? 'スタイルをタップしてプレビュー・カスタマイズ'
                  : 'Select a style to preview and customize'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isJa ? '閉じる' : 'Close'}
            className="w-9 h-9 rounded-full hover:bg-white/[0.1] flex items-center justify-center text-white/65 hover:text-white transition cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Main Scrollable Content: Grid View OR Focused Detail Carousel */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
          {viewMode === 'grid' ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
              {PLAYER_STYLE_CATALOG.map((item) => {
                const isSelected = config.style === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setFocusedStyle(item.id);
                      setViewMode('detail');
                    }}
                    className={`group relative rounded-2xl p-3 text-left transition-all cursor-pointer flex flex-col border ${
                      isSelected
                        ? 'border-white/45 bg-white/[0.09] shadow-[0_12px_32px_rgba(0,0,0,0.45)]'
                        : 'border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.07] hover:border-white/20'
                    }`}
                  >
                    {/* Card Preview Viewport */}
                    <div
                      className="relative w-full aspect-[4/4.3] rounded-xl overflow-hidden flex flex-col items-center justify-between py-3 px-2.5 border border-white/[0.06]"
                      style={{
                        background:
                          item.id === 'modern-vinyl'
                            ? `linear-gradient(160deg, ${palette.c1} 0%, ${palette.c2} 55%, #0c0e14 100%)`
                            : `linear-gradient(160deg, ${palette.c2} 0%, #101218 55%, #090a0e 100%)`,
                      }}
                    >
                      {isSelected && (
                        <span className="absolute top-2 left-2 z-20 px-2 py-0.5 rounded-md bg-white text-zinc-950 text-[10px] font-bold tracking-tight shadow-sm">
                          {isJa ? '適用中' : 'Active'}
                        </span>
                      )}

                      <div className="flex-1 flex items-center justify-center w-full">
                        <MusicPhysicalMediaStage
                          track={track}
                          isPlaying={isPlaying}
                          config={config}
                          palette={palette}
                          isJa={isJa}
                          reducedMotion={reducedMotion}
                          previewMode
                          overrideStyle={item.id}
                          size="sm"
                        />
                      </div>

                      {/* Mini Mock Player Controls Silhouette (matches uploaded video cards) */}
                      <div className="w-full pt-1.5 space-y-1.5 opacity-75">
                        <div className="text-[10.5px] font-semibold text-white truncate">
                          {previewTitle}
                        </div>
                        <div className="text-[9px] text-white/55 truncate -mt-1">
                          {previewArtist}
                        </div>
                        <div className="h-[2px] w-full rounded-full bg-white/15 overflow-hidden">
                          <div className="h-full w-[42%] rounded-full bg-white/80" />
                        </div>
                        <div className="flex items-center justify-center gap-3 text-white/75 pt-0.5">
                          <RoundedSkipIcon direction="prev" size={10} />
                          <span className="w-5 h-5 rounded-full bg-white/18 flex items-center justify-center">
                            <RoundedPlayPauseIcon isPlaying size={10} />
                          </span>
                          <RoundedSkipIcon direction="next" size={10} />
                        </div>
                      </div>
                    </div>

                    {/* Style Label Beneath Card */}
                    <div className="mt-2.5 flex items-center justify-between gap-2 px-0.5">
                      <span className="text-[13px] font-semibold text-white truncate">
                        {isJa ? item.labelJa : item.labelEn}
                      </span>
                      {isSelected && <Check size={14} className="text-white shrink-0" />}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            /* Focused Detail Carousel View (matches video 0:10 & 0:24) */
            <div className="flex flex-col items-center py-2">
              <div className="relative w-full flex items-center justify-center gap-3 sm:gap-5">
                <button
                  type="button"
                  onClick={() => stepFocus(-1)}
                  aria-label={isJa ? '前のスタイル' : 'Previous style'}
                  className="w-10 h-10 rounded-full bg-white/[0.07] hover:bg-white/[0.15] border border-white/10 flex items-center justify-center text-white/80 hover:text-white transition cursor-pointer shrink-0"
                >
                  <ChevronLeft size={20} />
                </button>

                {/* Focused Live Preview Card */}
                <div
                  className="relative w-full max-w-[330px] rounded-[24px] p-5 border border-white/[0.12] shadow-[0_24px_60px_rgba(0,0,0,0.65)] flex flex-col items-center overflow-hidden"
                  style={{
                    background:
                      focusedStyle === 'modern-vinyl'
                        ? `linear-gradient(160deg, ${palette.c1} 0%, ${palette.c2} 50%, #0d0f16 100%)`
                        : `linear-gradient(160deg, ${palette.c2} 0%, #11131a 55%, #090a0e 100%)`,
                  }}
                >
                  {/* Tap stage in preview to toggle play/pause preview */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setPreviewPlaying((v) => !v)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setPreviewPlaying((v) => !v);
                      }
                    }}
                    title={isJa ? 'タップして再生／一時停止モーションを確認' : 'Tap to preview play/pause motion'}
                    className="cursor-pointer py-2"
                  >
                    <MusicPhysicalMediaStage
                      track={track}
                      isPlaying={previewPlaying}
                      config={config}
                      palette={palette}
                      isJa={isJa}
                      reducedMotion={reducedMotion}
                      previewMode
                      overrideStyle={focusedStyle}
                      size="md"
                    />
                  </div>

                  {/* Mini Track Info & Preview Play/Pause Toggle */}
                  <div className="w-full mt-2 space-y-2.5 text-center">
                    <div>
                      <div className="text-[15px] font-bold text-white truncate">{previewTitle}</div>
                      <div className="text-[12px] text-white/60 truncate">{previewArtist}</div>
                    </div>
                    <div className="h-[3px] w-full rounded-full bg-white/15 overflow-hidden">
                      <div className="h-full w-[44%] rounded-full bg-white/85" />
                    </div>
                    <div className="flex items-center justify-center gap-5 pt-0.5 text-white/80">
                      <RoundedSkipIcon direction="prev" size={16} className="opacity-55" />
                      <button
                        type="button"
                        onClick={() => setPreviewPlaying((v) => !v)}
                        aria-label={previewPlaying ? 'Pause preview' : 'Play preview'}
                        className="music-transport-press w-10 h-10 rounded-full bg-white text-zinc-950 hover:scale-105 transition flex items-center justify-center cursor-pointer shadow-md"
                      >
                        <RoundedPlayPauseIcon isPlaying={previewPlaying} size={18} />
                      </button>
                      <RoundedSkipIcon direction="next" size={16} className="opacity-55" />
                    </div>
                  </div>

                  {/* Confirmation Check Toast (matching video 0:11 / 0:25) */}
                  {appliedToastVisible && (
                    <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-black/30 backdrop-blur-[2px]">
                      <div className="px-5 py-3.5 rounded-2xl bg-zinc-950/92 border border-white/15 shadow-2xl flex flex-col items-center gap-1.5">
                        <div className="w-8 h-8 rounded-full border border-white/75 flex items-center justify-center text-white">
                          <Check size={16} strokeWidth={2.5} />
                        </div>
                        <span className="text-[12px] font-semibold text-white">
                          {isJa ? '正常に適用されました' : 'Applied successfully'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => stepFocus(1)}
                  aria-label={isJa ? '次のスタイル' : 'Next style'}
                  className="w-10 h-10 rounded-full bg-white/[0.07] hover:bg-white/[0.15] border border-white/10 flex items-center justify-center text-white/80 hover:text-white transition cursor-pointer shrink-0"
                >
                  <ChevronRight size={20} />
                </button>
              </div>

              {/* Dots + Apply Button */}
              <div className="mt-4 flex flex-col items-center gap-3 w-full max-w-[330px]">
                <div className="flex items-center gap-1.5">
                  {PLAYER_STYLE_CATALOG.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setFocusedStyle(s.id)}
                      aria-label={isJa ? s.labelJa : s.labelEn}
                      className={`h-1.5 rounded-full transition-all cursor-pointer ${
                        s.id === focusedStyle ? 'w-5 bg-white' : 'w-1.5 bg-white/25 hover:bg-white/50'
                      }`}
                    />
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => applyFocusedStyle(focusedStyle)}
                  className={`w-full h-11 rounded-full text-[13.5px] font-bold transition cursor-pointer flex items-center justify-center gap-2 ${
                    config.style === focusedStyle
                      ? 'bg-white/[0.12] text-white/75 border border-white/15 hover:bg-white/[0.16]'
                      : 'bg-white text-zinc-950 hover:bg-white/90 shadow-lg'
                  }`}
                >
                  {config.style === focusedStyle ? (
                    <>
                      <Check size={15} />
                      <span>{isJa ? '適用済み' : 'Applied'}</span>
                    </>
                  ) : (
                    <span>{isJa ? 'このスタイルを適用' : 'Apply Style'}</span>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Fine-Tuning Customization Bar + Track-End Drop Test */}
        <div className="shrink-0 border-t border-white/[0.08] bg-black/35 px-5 py-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {/* 1. Spin Speed */}
            <div className="space-y-1">
              <div className="text-[10.5px] text-white/50 font-medium">
                {isJa ? '回転速度' : 'Spin Speed'}
              </div>
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-white/[0.06]">
                {(
                  [
                    { id: 'slow', ja: '遅め', en: 'Slow' },
                    { id: 'normal', ja: '標準', en: 'Std' },
                    { id: 'fast', ja: '速め', en: 'Fast' },
                  ] as Array<{ id: PlayerSpinSpeed; ja: string; en: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeConfig({ ...config, spinSpeed: opt.id })}
                    className={`h-7 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                      config.spinSpeed === opt.id
                        ? 'bg-white text-zinc-950'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    {isJa ? opt.ja : opt.en}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Sleeve Disc Slide Depth */}
            <div className="space-y-1">
              <div className="text-[10.5px] text-white/50 font-medium">
                {isJa ? '袋からの露出量' : 'Disc Slide'}
              </div>
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-white/[0.06]">
                {(
                  [
                    { id: 'subtle', ja: '控えめ', en: '36%' },
                    { id: 'half', ja: '半分', en: '50%' },
                    { id: 'wide', ja: '大きめ', en: '60%' },
                  ] as Array<{ id: DiscSlideAmount; ja: string; en: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeConfig({ ...config, discSlideAmount: opt.id })}
                    className={`h-7 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                      config.discSlideAmount === opt.id
                        ? 'bg-white text-zinc-950'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    {isJa ? opt.ja : opt.en}
                  </button>
                ))}
              </div>
            </div>

            {/* 3. Track-End Gravity Drop Trigger */}
            <div className="space-y-1">
              <div className="text-[10.5px] text-white/50 font-medium">
                {isJa ? '曲終了時の落下演出' : 'End Gravity Drop'}
              </div>
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-white/[0.06]">
                {(
                  [
                    { id: 'auto-end', ja: '自動終了', en: 'Auto' },
                    { id: 'always', ja: '常時', en: 'Always' },
                    { id: 'off', ja: 'オフ', en: 'Off' },
                  ] as Array<{ id: DropTriggerMode; ja: string; en: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeConfig({ ...config, dropTrigger: opt.id })}
                    className={`h-7 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                      config.dropTrigger === opt.id
                        ? 'bg-white text-zinc-950'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    {isJa ? opt.ja : opt.en}
                  </button>
                ))}
              </div>
            </div>

            {/* 4. Tonearm Toggle (Vinyl Styles) */}
            <div className="space-y-1">
              <div className="text-[10.5px] text-white/50 font-medium">
                {isJa ? 'トーンアーム演出' : 'Tonearm Motion'}
              </div>
              <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-white/[0.06]">
                <button
                  type="button"
                  onClick={() => onChangeConfig({ ...config, tonearmEnabled: true })}
                  className={`h-7 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                    config.tonearmEnabled
                      ? 'bg-white text-zinc-950'
                      : 'text-white/65 hover:text-white'
                  }`}
                >
                  {isJa ? 'オン' : 'On'}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeConfig({ ...config, tonearmEnabled: false })}
                  className={`h-7 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                    !config.tonearmEnabled
                      ? 'bg-white text-zinc-950'
                      : 'text-white/65 hover:text-white'
                  }`}
                >
                  {isJa ? 'オフ' : 'Off'}
                </button>
              </div>
            </div>
          </div>

          {/* Real Track-End Animation Test Action */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
            <span className="text-[11px] text-white/50">
              {isJa
                ? '再生中の実曲を使ってディスク落下〜次曲切替演出を確認できます'
                : 'Preview the real gravity-drop & next-sleeve transition using the active track'}
            </span>
            <button
              type="button"
              disabled={!canTestEnd}
              onClick={() => {
                if (canTestEnd && onTestEndTransition) {
                  onTestEndTransition();
                }
              }}
              className={`h-8 px-3.5 rounded-lg text-[11.5px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                canTestEnd
                  ? 'bg-white/[0.12] hover:bg-white/[0.2] text-white border border-white/15 cursor-pointer'
                  : 'bg-white/[0.04] text-white/30 border border-white/[0.06] cursor-not-allowed'
              }`}
            >
              <FastForward size={13} />
              <span>{isJa ? '残り3秒へスキップして試す' : 'Skip to Last 3s'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
