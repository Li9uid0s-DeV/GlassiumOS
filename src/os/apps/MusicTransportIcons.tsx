import React, { useEffect, useRef, useState } from 'react';

/**
 * Rounded Apple Music–style transport glyphs & tactile animations:
 * - Play / Pause: soft rounded triangle smoothly morphing into two rounded vertical bars (and back)
 * - Previous / Next: double rounded triangles sliding out/in smoothly on each press
 * - Tactile press-down shrink (scale 0.86) with spring rebound
 */

const ROUNDED_PLAY_TRIANGLE_PATH =
  'M8.6 5.6 C8.6 4.45 9.85 3.74 10.84 4.33 L20.05 9.83 C21.0 10.4 21.0 11.77 20.05 12.34 L10.84 17.84 C9.85 18.43 8.6 17.72 8.6 16.57 Z';

// Double rounded right-pointing triangles matching the rounded transport aesthetic
const DOUBLE_FORWARD_LEFT_PATH =
  'M4.2 7.25 C4.2 6.22 5.32 5.58 6.2 6.12 L12.35 9.87 C13.2 10.39 13.2 11.61 12.35 12.13 L6.2 15.88 C5.32 16.42 4.2 15.78 4.2 14.75 Z';
const DOUBLE_FORWARD_RIGHT_PATH =
  'M12.6 7.25 C12.6 6.22 13.72 5.58 14.6 6.12 L20.75 9.87 C21.6 10.39 21.6 11.61 20.75 12.13 L14.6 15.88 C13.72 16.42 12.6 15.78 12.6 14.75 Z';

export interface RoundedPlayPauseIconProps {
  isPlaying: boolean;
  size?: number;
  className?: string;
}

export const RoundedPlayPauseIcon: React.FC<RoundedPlayPauseIconProps> = ({
  isPlaying,
  size = 22,
  className = '',
}) => {
  return (
    <span
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {/* Rounded Play Triangle */}
      <svg
        viewBox="0 0 24 22"
        width={size}
        height={size}
        className="absolute inset-0 transition-all duration-[210ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
        style={{
          opacity: isPlaying ? 0 : 1,
          transform: isPlaying
            ? 'scale(0.55) rotate(-14deg)'
            : 'scale(1) translateX(4%) rotate(0deg)',
        }}
      >
        <path d={ROUNDED_PLAY_TRIANGLE_PATH} fill="currentColor" />
      </svg>

      {/* Two Rounded Vertical Pause Bars */}
      <svg
        viewBox="0 0 24 22"
        width={size}
        height={size}
        className="absolute inset-0 transition-all duration-[210ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
        style={{
          opacity: isPlaying ? 1 : 0,
          transform: isPlaying ? 'scale(1)' : 'scale(0.58)',
        }}
      >
        <rect
          x="5.8"
          y="3.6"
          width="4.4"
          height="14.8"
          rx="1.65"
          fill="currentColor"
          className="transition-transform duration-[220ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
          style={{
            transformOrigin: '8px 11px',
            transform: isPlaying ? 'translateX(0px) scaleY(1)' : 'translateX(2px) scaleY(0.75)',
          }}
        />
        <rect
          x="13.8"
          y="3.6"
          width="4.4"
          height="14.8"
          rx="1.65"
          fill="currentColor"
          className="transition-transform duration-[220ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
          style={{
            transformOrigin: '16px 11px',
            transform: isPlaying ? 'translateX(0px) scaleY(1)' : 'translateX(-2px) scaleY(0.75)',
          }}
        />
      </svg>
    </span>
  );
};

export interface RoundedSkipIconProps {
  direction: 'prev' | 'next';
  /** Increment on every button press to trigger the sliding swap animation */
  triggerSeq?: number;
  size?: number;
  className?: string;
}

export const RoundedSkipIcon: React.FC<RoundedSkipIconProps> = ({
  direction,
  triggerSeq = 0,
  size = 24,
  className = '',
}) => {
  const [animating, setAnimating] = useState(false);
  const firstRef = useRef(true);

  useEffect(() => {
    if (firstRef.current) {
      firstRef.current = false;
      return;
    }
    if (triggerSeq <= 0) return;
    setAnimating(false);
    const raf = window.requestAnimationFrame(() => {
      setAnimating(true);
    });
    const timer = window.setTimeout(() => {
      setAnimating(false);
    }, 300);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [triggerSeq]);

  const flipStyle = direction === 'prev' ? { transform: 'scaleX(-1)' } : undefined;

  return (
    <span
      className={`relative inline-flex items-center justify-center shrink-0 overflow-hidden ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 22"
        width={size}
        height={size}
        style={flipStyle}
        className="overflow-visible"
      >
        {/* Entering back triangle (only visible during slide swap) */}
        <path
          d={DOUBLE_FORWARD_LEFT_PATH}
          fill="currentColor"
          className={
            animating
              ? 'music-skip-enter motion-reduce:hidden'
              : 'opacity-0 pointer-events-none'
          }
        />
        {/* Trailing triangle sliding into leading slot */}
        <path
          d={DOUBLE_FORWARD_LEFT_PATH}
          fill="currentColor"
          className={animating ? 'music-skip-shift motion-reduce:transform-none' : ''}
        />
        {/* Leading triangle sliding out & fading */}
        <path
          d={DOUBLE_FORWARD_RIGHT_PATH}
          fill="currentColor"
          className={animating ? 'music-skip-exit motion-reduce:transform-none' : ''}
        />
      </svg>
    </span>
  );
};
