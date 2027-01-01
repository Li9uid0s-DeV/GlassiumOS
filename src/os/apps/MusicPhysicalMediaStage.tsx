import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Disc3 } from 'lucide-react';
import type { MonochromeTrack } from '../proxyService';
import {
  type PlayerStyleConfig,
  type PlayerStyleId,
  getDiscSlidePercent,
  getSpinDurationSeconds,
} from './MusicPlayerStyleTypes';

interface ArtworkPaletteLike {
  dominant: string;
  c1: string;
  c2: string;
  c3: string;
  accent?: string;
}

interface DroppingTrackSnapshot {
  id: string;
  title: string;
  artworkUrl?: string;
  key: string;
}

export interface MusicPhysicalMediaStageProps {
  track: MonochromeTrack | null;
  isPlaying: boolean;
  config: PlayerStyleConfig;
  palette: ArtworkPaletteLike;
  isJa: boolean;
  reducedMotion?: boolean;
  /** Preview mode disables global audio event listeners and scales nicely for style picker cards */
  previewMode?: boolean;
  overrideStyle?: PlayerStyleId;
  size?: 'sm' | 'md' | 'lg';
  onTogglePlay?: () => void;
}

const STAGE_KEYFRAMES_CSS = `
@keyframes glassium-media-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
@keyframes glassium-disc-gravity-drop {
  0% {
    transform: translate3d(var(--drop-start-x, 50%), 0px, 0) rotate(0deg) scale(1);
    opacity: 1;
  }
  26% {
    transform: translate3d(calc(var(--drop-start-x, 50%) + 42%), 10px, 0) rotate(24deg) scale(0.99);
    opacity: 1;
  }
  58% {
    transform: translate3d(calc(var(--drop-start-x, 50%) + 48%), 120px, 0) rotate(72deg) scale(0.95);
    opacity: 0.78;
  }
  100% {
    transform: translate3d(calc(var(--drop-start-x, 50%) + 54%), 310px, 0) rotate(138deg) scale(0.86);
    opacity: 0;
  }
}
@keyframes glassium-sleeve-enter {
  0% {
    transform: translate3d(-26px, 8px, 0) scale(0.94);
    opacity: 0;
  }
  100% {
    transform: translate3d(0px, 0px, 0) scale(1);
    opacity: 1;
  }
}
`;

const ArtworkFill: React.FC<{
  artworkUrl?: string;
  title: string;
  palette: ArtworkPaletteLike;
  className?: string;
  iconSize?: number;
}> = ({ artworkUrl, title, palette, className = '', iconSize = 44 }) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [artworkUrl]);

  if (artworkUrl && !imgFailed) {
    return (
      <img
        src={artworkUrl}
        alt={title}
        draggable={false}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`w-full h-full object-cover select-none ${className}`}
      />
    );
  }

  return (
    <div
      className={`w-full h-full flex items-center justify-center ${className}`}
      style={{
        background: `linear-gradient(135deg, ${palette.c1} 0%, ${palette.c2} 52%, ${palette.c3} 100%)`,
      }}
    >
      <Disc3 size={iconSize} className="text-white/40" />
    </div>
  );
};

/** Realistic pivoting tonearm SVG used by Classic Vinyl & Modern Vinyl */
const TonearmSvg: React.FC<{
  engaged: boolean;
  modern?: boolean;
}> = ({ engaged, modern = false }) => {
  const angle = engaged ? 21 : -5;
  return (
    <svg
      viewBox="0 0 80 180"
      aria-hidden="true"
      className="pointer-events-none select-none w-full h-full overflow-visible"
    >
      {/* Pivot Base */}
      <circle
        cx="54"
        cy="26"
        r={modern ? '11' : '9.5'}
        fill={modern ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.16)'}
        stroke="rgba(255,255,255,0.45)"
        strokeWidth="1.4"
      />
      <circle cx="54" cy="26" r="4.5" fill="rgba(255,255,255,0.9)" />

      {/* Rotating Arm Group around pivot (54, 26) */}
      <g
        style={{
          transformOrigin: '54px 26px',
          transform: `rotate(${angle}deg)`,
          transition: 'transform 620ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* Counterweight */}
        <rect
          x="50.5"
          y="7"
          width="7"
          height="11"
          rx="3"
          fill="rgba(235,238,245,0.88)"
        />
        {/* Curved or Straight Tonearm Shaft */}
        {modern ? (
          <path
            d="M54 26 L54 128 L42 146"
            fill="none"
            stroke="rgba(255,255,255,0.92)"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="drop-shadow(0 3px 5px rgba(0,0,0,0.45))"
          />
        ) : (
          <path
            d="M54 26 C55 68, 56 102, 48 128 C45 137, 41 143, 37 149"
            fill="none"
            stroke="rgba(255,255,255,0.94)"
            strokeWidth="3.4"
            strokeLinecap="round"
            filter="drop-shadow(0 4px 6px rgba(0,0,0,0.55))"
          />
        )}
        {/* Headshell / Cartridge */}
        <rect
          x={modern ? '35.5' : '30.5'}
          y={modern ? '141' : '144'}
          width="9"
          height="17"
          rx="3"
          transform={modern ? 'rotate(28 40 149)' : 'rotate(24 35 152)'}
          fill="rgba(255,255,255,0.96)"
          stroke="rgba(15,23,42,0.35)"
          strokeWidth="1"
        />
      </g>
    </svg>
  );
};

/** 6-spoke cassette reel hub */
const CassetteReel: React.FC<{
  spinning: boolean;
  durationSec: number;
  sizeClass: string;
}> = ({ spinning, durationSec, sizeClass }) => (
  <div
    className={`relative rounded-full border-2 border-white/70 bg-zinc-950/90 shadow-inner flex items-center justify-center ${sizeClass}`}
    style={{
      animation: `glassium-media-spin ${Math.max(3.5, durationSec * 0.42)}s linear infinite`,
      animationPlayState: spinning ? 'running' : 'paused',
    }}
  >
    {/* Inner teeth spokes */}
    {[0, 60, 120, 180, 240, 300].map((deg) => (
      <span
        key={deg}
        className="absolute w-[18%] h-[30%] bg-white/85 rounded-full"
        style={{
          transform: `rotate(${deg}deg) translateY(-95%)`,
        }}
      />
    ))}
    <div className="w-[42%] h-[42%] rounded-full bg-black border border-white/40" />
  </div>
);

export const MusicPhysicalMediaStage: React.FC<MusicPhysicalMediaStageProps> = ({
  track,
  isPlaying,
  config,
  palette,
  isJa,
  reducedMotion = false,
  previewMode = false,
  overrideStyle,
  size = 'lg',
  onTogglePlay,
}) => {
  const activeStyle: PlayerStyleId = overrideStyle || config.style;
  const spinDurationSec = getSpinDurationSeconds(config.spinSpeed);
  const { discOutPct, sleeveShiftPct } = getDiscSlidePercent(config.discSlideAmount);

  // Track-end gravity drop + incoming sleeve transition state
  const [droppingTrack, setDroppingTrack] = useState<DroppingTrackSnapshot | null>(null);
  const [enterKey, setEnterKey] = useState<string>(track?.id || 'initial');
  const [isTrackEndingHold, setIsTrackEndingHold] = useState(false);

  const prevTrackRef = useRef<MonochromeTrack | null>(track);
  const pendingEndedFlagRef = useRef<boolean>(false);
  const dropTimerRef = useRef<number | null>(null);
  const endedHoldTimerRef = useRef<number | null>(null);

  const triggerDropSnapshot = useCallback(
    (snapshotTrack: MonochromeTrack | null) => {
      if (!snapshotTrack || reducedMotion || previewMode || config.dropTrigger === 'off') return;
      if (dropTimerRef.current) window.clearTimeout(dropTimerRef.current);
      setDroppingTrack({
        id: snapshotTrack.id,
        title: snapshotTrack.title,
        artworkUrl: snapshotTrack.artworkUrl,
        key: `${snapshotTrack.id}-${Date.now()}`,
      });
      dropTimerRef.current = window.setTimeout(() => {
        setDroppingTrack(null);
      }, 860);
    },
    [reducedMotion, previewMode, config.dropTrigger]
  );

  // Listen to real GlobalAudio track-ended event
  useEffect(() => {
    if (previewMode) return;
    const onMusicEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ event?: string }>).detail;
      if (detail?.event === 'track-ended') {
        pendingEndedFlagRef.current = true;
        const current = prevTrackRef.current;
        if (config.dropTrigger !== 'off' && current && activeStyle === 'sleeve-disc') {
          triggerDropSnapshot(current);
          setIsTrackEndingHold(true);
          if (endedHoldTimerRef.current) window.clearTimeout(endedHoldTimerRef.current);
          endedHoldTimerRef.current = window.setTimeout(() => {
            setIsTrackEndingHold(false);
            pendingEndedFlagRef.current = false;
          }, 900);
        }
      }
    };
    window.addEventListener('glassium-music-event', onMusicEvent);
    return () => window.removeEventListener('glassium-music-event', onMusicEvent);
  }, [previewMode, config.dropTrigger, activeStyle, triggerDropSnapshot]);

  // Detect track switch (auto-advance or manual next/prev)
  useEffect(() => {
    if (previewMode) {
      prevTrackRef.current = track;
      return;
    }
    const prev = prevTrackRef.current;
    if (prev && track && prev.id !== track.id) {
      const wasNaturalEnd = pendingEndedFlagRef.current;
      pendingEndedFlagRef.current = false;
      setIsTrackEndingHold(false);

      if (activeStyle === 'sleeve-disc') {
        if (config.dropTrigger === 'always' && !wasNaturalEnd) {
          triggerDropSnapshot(prev);
        }
        setEnterKey(`${track.id}-${Date.now()}`);
      } else {
        setEnterKey(`${track.id}-${Date.now()}`);
      }
    }
    prevTrackRef.current = track;
  }, [track, previewMode, activeStyle, config.dropTrigger, triggerDropSnapshot]);

  useEffect(() => {
    return () => {
      if (dropTimerRef.current) window.clearTimeout(dropTimerRef.current);
      if (endedHoldTimerRef.current) window.clearTimeout(endedHoldTimerRef.current);
    };
  }, []);

  const title = track?.title || (isJa ? '再生中の曲' : 'Now Playing');
  const artworkUrl = track?.artworkUrl;
  const shouldSpin = isPlaying && !reducedMotion;

  // Responsive box sizes
  const boxDimClass =
    size === 'sm'
      ? 'w-[104px] h-[104px]'
      : size === 'md'
      ? 'w-[184px] h-[184px]'
      : 'w-[220px] h-[220px] sm:w-[248px] sm:h-[248px]';

  const stageWrapperClass =
    size === 'sm'
      ? 'w-[138px] h-[116px]'
      : size === 'md'
      ? 'w-[258px] h-[204px]'
      : 'w-[300px] sm:w-[348px] h-[240px] sm:h-[268px]';

  const interactiveProps =
    !previewMode && onTogglePlay
      ? {
          role: 'button' as const,
          tabIndex: 0,
          onClick: onTogglePlay,
          onKeyDown: (e: React.KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onTogglePlay();
            }
          },
          title: isPlaying
            ? isJa
              ? 'タップして一時停止'
              : 'Tap to pause'
            : isJa
            ? 'タップして再生'
            : 'Tap to play',
          'aria-label': isPlaying
            ? isJa
              ? 'アートワークをタップして一時停止'
              : 'Tap artwork to pause'
            : isJa
            ? 'アートワークをタップして再生'
            : 'Tap artwork to play',
        }
      : {};

  return (
    <div
      {...interactiveProps}
      className={`relative flex items-center justify-center select-none ${stageWrapperClass} ${
        !previewMode && onTogglePlay
          ? 'cursor-pointer active:scale-[0.985] transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 rounded-3xl'
          : ''
      }`}
    >
      <style>{STAGE_KEYFRAMES_CSS}</style>

      {/* ====================================================================
          STYLE 1: SLEEVE & SLIDING ARTWORK DISC (DEFAULT HERO)
         ==================================================================== */}
      {activeStyle === 'sleeve-disc' && (
        <div
          key={enterKey}
          className={`relative ${boxDimClass}`}
          style={{
            animation:
              !previewMode && !reducedMotion && enterKey !== 'initial'
                ? 'glassium-sleeve-enter 440ms cubic-bezier(0.22, 1, 0.36, 1) both'
                : undefined,
          }}
        >
          {/* Ambient soft floor glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-4 rounded-2xl blur-2xl opacity-35 transition-opacity duration-500"
            style={{ backgroundColor: palette.accent || palette.c1 }}
          />

          {/* Centered Ensemble Shift: subtly slides left while disc emerges right so silhouette stays centered */}
          <div
            className="relative w-full h-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{
              transform:
                isPlaying && !isTrackEndingHold
                  ? `translate3d(${sleeveShiftPct}%, 0, 0)`
                  : 'translate3d(0%, 0, 0)',
            }}
          >
            {/* Gravity-Dropping Outgoing Disc Layer (plays on track end) */}
            {droppingTrack && (
              <div
                key={droppingTrack.key}
                aria-hidden="true"
                className="pointer-events-none absolute inset-[3%] z-[4] rounded-full overflow-hidden shadow-[0_24px_48px_rgba(0,0,0,0.75)] ring-1 ring-white/25"
                style={
                  {
                    '--drop-start-x': `${discOutPct}%`,
                    animation:
                      'glassium-disc-gravity-drop 840ms cubic-bezier(0.45, 0.04, 0.85, 0.32) forwards',
                  } as React.CSSProperties
                }
              >
                <ArtworkFill
                  artworkUrl={droppingTrack.artworkUrl}
                  title={droppingTrack.title}
                  palette={palette}
                  iconSize={size === 'sm' ? 24 : 40}
                />
                {/* Fine specular disc sheen & center spindle */}
                <div
                  className="pointer-events-none absolute inset-0 rounded-full"
                  style={{
                    background:
                      'radial-gradient(circle, transparent 16%, rgba(255,255,255,0.06) 17%, transparent 18%, transparent 56%, rgba(0,0,0,0.16) 96%, rgba(255,255,255,0.22) 100%)',
                  }}
                />
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="w-[18%] h-[18%] rounded-full bg-[#090b10] ring-2 ring-white/35 shadow-inner" />
                </div>
              </div>
            )}

            {/* Active Disc (printed with current track artwork, slides right on play, tucks in on pause) */}
            <div
              className="absolute inset-[3%] z-[5] transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                transform:
                  isPlaying && !isTrackEndingHold
                    ? `translate3d(${discOutPct}%, 0, 0)`
                    : 'translate3d(0%, 0, 0)',
                opacity: isTrackEndingHold ? 0 : 1,
              }}
            >
              <div
                className="relative w-full h-full rounded-full overflow-hidden shadow-[0_18px_42px_rgba(0,0,0,0.68)] ring-1 ring-white/25"
                style={{
                  animation: `glassium-media-spin ${spinDurationSec}s linear infinite`,
                  animationPlayState: shouldSpin ? 'running' : 'paused',
                }}
              >
                <ArtworkFill
                  artworkUrl={artworkUrl}
                  title={title}
                  palette={palette}
                  iconSize={size === 'sm' ? 24 : 40}
                />
                {/* Subtle vinyl/CD concentric sheen & glossy light wedge */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full"
                  style={{
                    background:
                      'conic-gradient(from 28deg, rgba(255,255,255,0.14) 0deg, transparent 42deg, transparent 175deg, rgba(255,255,255,0.11) 215deg, transparent 255deg, transparent 360deg)',
                  }}
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full"
                  style={{
                    background:
                      'repeating-radial-gradient(circle at center, transparent 0px, transparent 5px, rgba(0,0,0,0.09) 6px, transparent 7px)',
                  }}
                />
              </div>

              {/* Stationary Center Spindle Ring */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center"
              >
                <div className="w-[24%] h-[24%] rounded-full border border-white/30 bg-black/20 backdrop-blur-[1px] flex items-center justify-center">
                  <div className="w-[62%] h-[62%] rounded-full bg-[#07090e] ring-1 ring-white/35 shadow-[inset_0_2px_6px_rgba(0,0,0,0.9)]" />
                </div>
              </div>
            </div>

            {/* Square Artwork-Printed Jacket Sleeve (Foreground z-10) */}
            <div className="relative z-10 w-full h-full rounded-[14px] overflow-hidden bg-zinc-900 shadow-[14px_16px_38px_rgba(0,0,0,0.72),0_0_0_1px_rgba(255,255,255,0.15)]">
              <ArtworkFill
                artworkUrl={artworkUrl}
                title={title}
                palette={palette}
                iconSize={size === 'sm' ? 28 : 48}
              />

              {/* Paper Sleeve Spine Crease (Left Edge) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-[10px]"
                style={{
                  background:
                    'linear-gradient(90deg, rgba(255,255,255,0.18) 0%, rgba(0,0,0,0.22) 38%, rgba(255,255,255,0.08) 60%, transparent 100%)',
                }}
              />

              {/* Subtle Matte Laminated Sleeve Sheen */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    'linear-gradient(135deg, rgba(255,255,255,0.12) 0%, transparent 45%, rgba(0,0,0,0.16) 100%)',
                }}
              />

              {/* Right Sleeve Opening Inner Depth Shadow & Paper Lip */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-[14px]"
                style={{
                  background:
                    'linear-gradient(270deg, rgba(0,0,0,0.52) 0%, rgba(0,0,0,0.18) 45%, transparent 100%)',
                  boxShadow: 'inset -1px 0 0 rgba(255,255,255,0.24)',
                }}
              />
            </div>

            {/* Cast Drop Shadow From Sleeve Right Lip Onto Emerging Disc */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-[4%] bottom-[4%] right-[-10px] w-[14px] z-[7] transition-opacity duration-500"
              style={{
                opacity: isPlaying && !isTrackEndingHold ? 0.85 : 0,
                background:
                  'linear-gradient(90deg, rgba(0,0,0,0.62) 0%, rgba(0,0,0,0.18) 55%, transparent 100%)',
                filter: 'blur(2px)',
              }}
            />
          </div>
        </div>
      )}

      {/* ====================================================================
          STYLE 2: CLASSIC VINYL + PIVOTING TONEARM (VIDEO 0:00-0:07)
         ==================================================================== */}
      {activeStyle === 'classic-vinyl' && (
        <div className={`relative flex items-center justify-center ${boxDimClass}`}>
          {/* Spinning Grooved Black Vinyl Disc */}
          <div
            className="relative w-full h-full rounded-full shadow-[0_24px_56px_rgba(0,0,0,0.75)] ring-1 ring-white/15 flex items-center justify-center overflow-hidden"
            style={{
              background:
                'radial-gradient(circle at center, #121216 0%, #1a1b20 34%, #0f1014 48%, #1d1e24 62%, #0d0e12 78%, #191a20 93%, #0b0c10 100%)',
              animation: `glassium-media-spin ${spinDurationSec}s linear infinite`,
              animationPlayState: shouldSpin ? 'running' : 'paused',
            }}
          >
            {/* Concentric Vinyl Micro-Grooves */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-[3%] rounded-full opacity-55"
              style={{
                background:
                  'repeating-radial-gradient(circle at center, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.06) 1px, transparent 1px, transparent 4px)',
              }}
            />
            {/* Diagonal Specular Sheen */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full"
              style={{
                background:
                  'conic-gradient(from 40deg, rgba(255,255,255,0.13) 0deg, transparent 46deg, transparent 175deg, rgba(255,255,255,0.11) 220deg, transparent 260deg)',
              }}
            />
            {/* Center Artwork Label */}
            <div className="relative w-[58%] h-[58%] rounded-full overflow-hidden ring-2 ring-black/75 shadow-[0_0_0_3px_rgba(255,255,255,0.08)]">
              <ArtworkFill
                artworkUrl={artworkUrl}
                title={title}
                palette={palette}
                iconSize={size === 'sm' ? 20 : 34}
              />
            </div>
          </div>

          {/* Stationary Center Spindle Hole */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <div className="w-[10%] h-[10%] rounded-full bg-[#07080c] ring-1 ring-white/25 shadow-inner" />
          </div>

          {/* Curved White Tonearm on Top-Right */}
          {config.tonearmEnabled && (
            <div
              className={`pointer-events-none absolute z-20 ${
                size === 'sm'
                  ? '-right-[18%] -top-[6%] w-[44%] h-[96%]'
                  : '-right-[20%] -top-[5%] w-[42%] h-[94%]'
              }`}
            >
              <TonearmSvg engaged={isPlaying} modern={false} />
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          STYLE 3: MODERN VINYL DECK (VIDEO CARD 2)
         ==================================================================== */}
      {activeStyle === 'modern-vinyl' && (
        <div
          className={`relative ${boxDimClass} rounded-[22px] p-[9%] border border-white/15 bg-white/[0.08] backdrop-blur-xl shadow-[0_24px_56px_rgba(0,0,0,0.6)] flex items-center justify-center`}
        >
          {/* Subtle Platter Recess */}
          <div className="relative w-full h-full rounded-full p-[3%] bg-black/45 shadow-[inset_0_2px_10px_rgba(0,0,0,0.7)] flex items-center justify-center">
            <div
              className="relative w-full h-full rounded-full overflow-hidden flex items-center justify-center ring-1 ring-white/15"
              style={{
                background:
                  'radial-gradient(circle at center, #14151a 0%, #1d1f28 45%, #111218 75%, #20222c 100%)',
                animation: `glassium-media-spin ${spinDurationSec}s linear infinite`,
                animationPlayState: shouldSpin ? 'running' : 'paused',
              }}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-full opacity-45"
                style={{
                  background:
                    'repeating-radial-gradient(circle at center, rgba(255,255,255,0.08) 0px, transparent 1.5px, transparent 4px)',
                }}
              />
              <div className="relative w-[64%] h-[64%] rounded-full overflow-hidden ring-2 ring-black/60 shadow-lg">
                <ArtworkFill
                  artworkUrl={artworkUrl}
                  title={title}
                  palette={palette}
                  iconSize={size === 'sm' ? 18 : 30}
                />
              </div>
            </div>

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
            >
              <div className="w-[10%] h-[10%] rounded-full bg-zinc-950 ring-1 ring-white/30" />
            </div>
          </div>

          {/* Sleek Modern Tonearm Inside Corner */}
          {config.tonearmEnabled && (
            <div className="pointer-events-none absolute right-[2%] top-[4%] w-[36%] h-[84%] z-20">
              <TonearmSvg engaged={isPlaying} modern />
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          STYLE 4: PORTABLE CD PLAYER (VIDEO 0:11-0:22)
         ==================================================================== */}
      {activeStyle === 'cd-player' && (
        <div
          className={`relative ${boxDimClass} rounded-[26px] border border-white/14 bg-gradient-to-br from-white/[0.11] via-white/[0.06] to-black/35 backdrop-blur-xl shadow-[0_26px_60px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.18)] flex items-center justify-center overflow-hidden`}
        >
          {/* Twin Curved Speaker Grilles (Left & Right) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-[4.5%] top-[24%] bottom-[24%] w-[10%] rounded-full opacity-40"
            style={{
              backgroundImage: 'radial-gradient(rgba(255,255,255,0.7) 1px, transparent 1px)',
              backgroundSize: size === 'sm' ? '3.5px 3.5px' : '5px 5px',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-[4.5%] top-[24%] bottom-[24%] w-[10%] rounded-full opacity-40"
            style={{
              backgroundImage: 'radial-gradient(rgba(255,255,255,0.7) 1px, transparent 1px)',
              backgroundSize: size === 'sm' ? '3.5px 3.5px' : '5px 5px',
            }}
          />

          {/* Subtle Corner Housing Pins */}
          <span className="pointer-events-none absolute top-[7%] left-[7%] w-1.5 h-1.5 rounded-full bg-white/20" />
          <span className="pointer-events-none absolute top-[7%] right-[7%] w-1.5 h-1.5 rounded-full bg-white/20" />
          <span className="pointer-events-none absolute bottom-[7%] left-[7%] w-1.5 h-1.5 rounded-full bg-white/20" />
          <span className="pointer-events-none absolute bottom-[7%] right-[7%] w-1.5 h-1.5 rounded-full bg-white/20" />

          {/* Circular CD Bay Cutout */}
          <div className="relative w-[78%] h-[78%] rounded-full bg-black/55 p-[2.5%] ring-1 ring-white/15 shadow-[inset_0_4px_14px_rgba(0,0,0,0.85)] flex items-center justify-center">
            <div
              className="relative w-full h-full rounded-full overflow-hidden ring-1 ring-white/25"
              style={{
                animation: `glassium-media-spin ${spinDurationSec}s linear infinite`,
                animationPlayState: shouldSpin ? 'running' : 'paused',
              }}
            >
              <ArtworkFill
                artworkUrl={artworkUrl}
                title={title}
                palette={palette}
                iconSize={size === 'sm' ? 22 : 38}
              />
              {/* CD Optical Specular Reflection */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-full"
                style={{
                  background:
                    'conic-gradient(from 15deg, rgba(255,255,255,0.18) 0deg, transparent 35deg, transparent 160deg, rgba(165,243,252,0.14) 195deg, rgba(244,114,182,0.10) 215deg, transparent 245deg)',
                }}
              />
            </div>

            {/* Translucent CD Clamping Ring + Hub */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
            >
              <div className="w-[26%] h-[26%] rounded-full bg-white/15 backdrop-blur-sm border border-white/35 flex items-center justify-center shadow-inner">
                <div className="w-[54%] h-[54%] rounded-full bg-zinc-950/90 border border-white/30" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          STYLE 5: CASSETTE TAPE DECK (VIDEO 0:24-0:32)
         ==================================================================== */}
      {activeStyle === 'cassette' && (
        <div
          className={`relative ${boxDimClass} rounded-[24px] p-[6%] border border-white/16 bg-gradient-to-b from-zinc-700/75 via-zinc-800/85 to-zinc-900/95 shadow-[0_26px_60px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.22)] flex flex-col justify-between overflow-hidden`}
        >
          {/* Corner Cassette Screws */}
          <span className="pointer-events-none absolute top-[5.5%] left-[5.5%] w-2 h-2 rounded-full bg-black/55 border border-white/20" />
          <span className="pointer-events-none absolute top-[5.5%] right-[5.5%] w-2 h-2 rounded-full bg-black/55 border border-white/20" />
          <span className="pointer-events-none absolute bottom-[5.5%] left-[5.5%] w-2 h-2 rounded-full bg-black/55 border border-white/20" />
          <span className="pointer-events-none absolute bottom-[5.5%] right-[5.5%] w-2 h-2 rounded-full bg-black/55 border border-white/20" />

          {/* Artwork-Printed Main Label Area */}
          <div className="relative flex-1 rounded-[14px] overflow-hidden border border-white/18 bg-zinc-950 shadow-inner">
            <ArtworkFill
              artworkUrl={artworkUrl}
              title={title}
              palette={palette}
              iconSize={size === 'sm' ? 22 : 38}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/15 via-transparent to-black/35"
            />

            {/* Center Tape Window Housing Twin Rotating Reels */}
            <div className="absolute inset-x-[10%] bottom-[13%] h-[42%] rounded-full bg-zinc-950/78 backdrop-blur-sm border border-white/25 px-[8%] flex items-center justify-between shadow-[inset_0_3px_8px_rgba(0,0,0,0.8)]">
              <CassetteReel
                spinning={shouldSpin}
                durationSec={spinDurationSec}
                sizeClass={size === 'sm' ? 'w-6 h-6' : size === 'md' ? 'w-10 h-10' : 'w-12 h-12'}
              />
              {/* Center Magnetic Tape Ribbon Window */}
              <div className="flex-1 mx-[6%] h-[44%] rounded-md bg-black/75 border border-white/15 flex items-center justify-center overflow-hidden">
                <div className="w-[75%] h-[2px] bg-white/25 rounded-full" />
              </div>
              <CassetteReel
                spinning={shouldSpin}
                durationSec={spinDurationSec}
                sizeClass={size === 'sm' ? 'w-6 h-6' : size === 'md' ? 'w-10 h-10' : 'w-12 h-12'}
              />
            </div>
          </div>

          {/* Bottom Raised Trapezoid Tape Head Bridge */}
          <div className="mt-[5%] mx-[12%] h-[16%] rounded-t-[10px] rounded-b-[4px] bg-black/45 border border-white/14 flex items-center justify-center gap-[14%] px-3 shadow-inner">
            <span className="w-2 h-2 rounded-full bg-black/80 border border-white/20" />
            <span className="w-3 h-1.5 rounded-sm bg-black/80 border border-white/20" />
            <span className="w-2 h-2 rounded-full bg-black/80 border border-white/20" />
          </div>
        </div>
      )}

      {/* ====================================================================
          STYLE 6: MINIMAL ARTWORK (DEFAULT CARD IN VIDEO)
         ==================================================================== */}
      {activeStyle === 'minimal' && (
        <div
          key={enterKey}
          className={`relative ${boxDimClass} rounded-[22px] overflow-hidden ring-1 ring-white/15 shadow-[0_24px_60px_rgba(0,0,0,0.7)] transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isPlaying ? 'scale-100' : 'scale-[0.94]'
          }`}
        >
          <ArtworkFill
            artworkUrl={artworkUrl}
            title={title}
            palette={palette}
            iconSize={size === 'sm' ? 26 : 48}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-black/15 via-transparent to-white/10"
          />
        </div>
      )}
    </div>
  );
};
