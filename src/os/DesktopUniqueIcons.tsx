import React from 'react';

export type DesktopUniqueIconId =
  // Desktop core & context menu / top pills
  | 'desktop-live-world'
  | 'desktop-sticky-sync'
  | 'desktop-lyric-ribbon'
  | 'desktop-export-track'
  // Spotlight / DesktopOverlaySuite (zero duplicates)
  | 'spotlight-timer-preset'
  | 'spotlight-timer-custom'
  | 'spotlight-dynamic-dark'
  | 'spotlight-dynamic-light'
  | 'spotlight-pip-video'
  | 'spotlight-song-radar'
  // GlasiusCard Desktop AI & Quick Chips
  | 'glasius-ai-core'
  | 'glasius-chip-cinema'
  | 'glasius-chip-music'
  | 'glasius-chip-games'
  | 'glasius-chip-theme'
  | 'glasius-chip-macos'
  | 'glasius-chip-executed'
  // LockScreen unique wallpaper & mode emblems
  | 'lock-bing-valley'
  | 'lock-sync-mirror'
  | 'lock-custom-frame'
  | 'lock-preset-prism'
  | 'lock-aurora-curtain'
  | 'lock-depth-parallax'
  | 'lock-ai-dialogue'
  // DynamicWorldWallpaper 10 distinct Japan location emblems (zero repeated building/mountain glyphs!)
  | 'loc-saitama'
  | 'loc-tokyo'
  | 'loc-yokohama'
  | 'loc-osaka'
  | 'loc-tsukuba'
  | 'loc-nagano'
  | 'loc-fuji'
  | 'loc-shirakawago'
  | 'loc-sapporo'
  | 'loc-custom'
  // DynamicWorldWallpaper terrain / HUD / engine badges
  | 'terrain-auto'
  | 'terrain-plains'
  | 'terrain-urban'
  | 'terrain-mountain'
  | 'env-rust-dsp'
  | 'env-snow-gauge'
  | 'env-audio-skyline'
  // DynamicWorldWallpaper 12 distinct weather emblems + auto
  | 'weather-auto'
  | 'weather-sunny'
  | 'weather-partly'
  | 'weather-cloudy'
  | 'weather-light-rain'
  | 'weather-rainy'
  | 'weather-heavy-rain'
  | 'weather-thunder'
  | 'weather-fog'
  | 'weather-snow'
  | 'weather-blizzard'
  | 'weather-sunshower'
  | 'weather-aurora';

export interface DesktopUniqueIconProps {
  id: DesktopUniqueIconId;
  size?: number;
  className?: string;
}

/**
 * Individually authored, zero-duplicate SVG emblems for GlassiumOS Desktop,
 * Overlay Suite, GlasiusCard, LockScreen, and DynamicWorldWallpaper.
 * Every distinct item uses its own unique visual geometry — never sharing
 * or repeating stock Unicode emojis.
 */
export function DesktopUniqueIcon({
  id,
  size = 15,
  className = '',
}: DesktopUniqueIconProps) {
  const base = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    className: `inline-block shrink-0 align-middle ${className}`.trim(),
  };

  switch (id) {
    case 'desktop-live-world':
      return (
        <svg {...base}>
          <circle cx="12" cy="12" r="8.5" stroke="#38bdf8" strokeWidth="1.7" fill="rgba(56,189,248,0.16)" />
          <path d="M4.2 10.5c2.2 1.2 4.8.8 6.8-.5 1.8-1.2 4.5-.8 8.4.4" stroke="#34d399" strokeWidth="1.6" />
          <path d="M5.5 15.5c2.6-1 5.6-.7 7.8.5 1.7.9 3.6.7 5.4-.3" stroke="#60a5fa" strokeWidth="1.5" />
          <ellipse cx="12" cy="12" rx="3.8" ry="8.4" stroke="#bae6fd" strokeWidth="1.2" opacity="0.7" />
        </svg>
      );

    case 'desktop-sticky-sync':
      return (
        <svg {...base}>
          <path d="M5 4.5h14v10.5L14.5 19.5H5V4.5Z" fill="rgba(250,204,21,0.22)" stroke="#facc15" strokeWidth="1.7" />
          <path d="M14.5 19.5V15h4.5" stroke="#fde047" strokeWidth="1.6" />
          <circle cx="12" cy="8.2" r="1.4" fill="#fb7185" />
          <line x1="12" y1="9.6" x2="12" y2="12.5" stroke="#fb7185" strokeWidth="1.5" />
        </svg>
      );

    case 'desktop-lyric-ribbon':
      return (
        <svg {...base}>
          <path d="M3.5 14.5c2.5-4.5 5-4.5 7.5 0s5 4.5 7.5 0" stroke="#fb7185" strokeWidth="1.8" />
          <circle cx="19.2" cy="11.5" r="2.2" fill="#f472b6" />
          <path d="M21.4 11.5V5.2l-3.2 1" stroke="#fbcfe8" strokeWidth="1.6" />
        </svg>
      );

    case 'desktop-export-track':
      return (
        <svg {...base}>
          <circle cx="9.5" cy="13.5" r="6" fill="rgba(244,63,94,0.22)" stroke="#fb7185" strokeWidth="1.7" />
          <circle cx="9.5" cy="13.5" r="1.8" fill="#ffe4e6" />
          <path d="M15 5.5h5.5V11" stroke="#38bdf8" strokeWidth="1.8" />
          <line x1="20.5" y1="5.5" x2="13.5" y2="12.5" stroke="#7dd3fc" strokeWidth="1.8" />
        </svg>
      );

    case 'spotlight-timer-preset':
      return (
        <svg {...base}>
          <circle cx="12" cy="13" r="7.5" fill="rgba(34,211,238,0.16)" stroke="#22d3ee" strokeWidth="1.7" />
          <path d="M12 13V8.2a4.8 4.8 0 0 1 4.4 2.9L12 13Z" fill="#67e8f9" />
          <line x1="9.5" y1="3.5" x2="14.5" y2="3.5" stroke="#a5f3fc" strokeWidth="1.8" />
        </svg>
      );

    case 'spotlight-timer-custom':
      return (
        <svg {...base}>
          <path d="M6.5 4h11l-4.2 6.8a1.5 1.5 0 0 0 0 1.6L17.5 20h-11l4.2-7.6a1.5 1.5 0 0 0 0-1.6L6.5 4Z" fill="rgba(56,189,248,0.18)" stroke="#38bdf8" strokeWidth="1.65" />
          <line x1="8.8" y1="17" x2="15.2" y2="17" stroke="#bae6fd" strokeWidth="1.6" />
        </svg>
      );

    case 'spotlight-dynamic-dark':
      return (
        <svg {...base}>
          <polygon points="12,3.5 19.5,8 19.5,16 12,20.5 4.5,16 4.5,8" fill="rgba(139,92,246,0.22)" stroke="#a78bfa" strokeWidth="1.6" />
          <path d="M13.8 8.3a4.3 4.3 0 1 0 2.7 6.8 3.5 3.5 0 1 1-2.7-6.8Z" fill="#ddd6fe" />
        </svg>
      );

    case 'spotlight-dynamic-light':
      return (
        <svg {...base}>
          <circle cx="12" cy="12" r="4.2" fill="#fde047" stroke="#f59e0b" strokeWidth="1.5" />
          <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M18 6l-1.6 1.6M7.6 16.4 6 18" stroke="#fcd34d" strokeWidth="1.7" />
        </svg>
      );

    case 'spotlight-pip-video':
      return (
        <svg {...base}>
          <rect x="3.5" y="5" width="17" height="14" rx="2.4" fill="rgba(244,63,94,0.16)" stroke="#fb7185" strokeWidth="1.7" />
          <rect x="11.5" y="11" width="7" height="5.5" rx="1.2" fill="#fda4af" />
          <polygon points="8,8.5 10.5,10 8,11.5" fill="#fff1f2" />
        </svg>
      );

    case 'spotlight-song-radar':
      return (
        <svg {...base}>
          <circle cx="10.2" cy="10.5" r="5.6" fill="rgba(244,114,182,0.18)" stroke="#f472b6" strokeWidth="1.7" />
          <line x1="14.4" y1="14.7" x2="19.5" y2="19.8" stroke="#f9a8d4" strokeWidth="1.9" />
          <circle cx="9.4" cy="12" r="1.4" fill="#fdf2f8" />
          <path d="M10.8 12V7.8l2.5-.6" stroke="#fdf2f8" strokeWidth="1.5" />
        </svg>
      );

    case 'glasius-ai-core':
      return (
        <svg {...base}>
          <polygon points="12,3 20,12 12,21 4,12" fill="rgba(34,211,238,0.2)" stroke="#22d3ee" strokeWidth="1.7" />
          <circle cx="12" cy="12" r="2.8" fill="#67e8f9" />
          <line x1="12" y1="3" x2="12" y2="9.2" stroke="#cffafe" strokeWidth="1.2" />
          <line x1="12" y1="14.8" x2="12" y2="21" stroke="#cffafe" strokeWidth="1.2" />
        </svg>
      );

    case 'glasius-chip-cinema':
      return (
        <svg {...base}>
          <rect x="4" y="8.5" width="16" height="11" rx="2" fill="rgba(251,146,60,0.22)" stroke="#fb923c" strokeWidth="1.6" />
          <path d="M4 8.5 6 4.5h13l-2 4" stroke="#fdba74" strokeWidth="1.6" />
          <line x1="9" y1="4.5" x2="7.5" y2="8.5" stroke="#fed7aa" strokeWidth="1.4" />
          <line x1="14" y1="4.5" x2="12.5" y2="8.5" stroke="#fed7aa" strokeWidth="1.4" />
        </svg>
      );

    case 'glasius-chip-music':
      return (
        <svg {...base}>
          <circle cx="11" cy="12.5" r="7.2" fill="rgba(244,63,94,0.22)" stroke="#fb7185" strokeWidth="1.6" />
          <circle cx="11" cy="12.5" r="2.2" fill="#fda4af" />
          <path d="M19.5 6.5 16 14.5" stroke="#fcd34d" strokeWidth="1.8" />
          <circle cx="19.5" cy="6.5" r="1.4" fill="#fde68a" />
        </svg>
      );

    case 'glasius-chip-games':
      return (
        <svg {...base}>
          <path d="M6.2 9h11.6a3.5 3.5 0 0 1 3.4 4.2l-.7 3.2a2.2 2.2 0 0 1-3.6 1.2l-1.9-1.6H9l-1.9 1.6a2.2 2.2 0 0 1-3.6-1.2l-.7-3.2A3.5 3.5 0 0 1 6.2 9Z" fill="rgba(168,85,247,0.24)" stroke="#c084fc" strokeWidth="1.6" />
          <line x1="7.5" y1="12.8" x2="10.5" y2="12.8" stroke="#f3e8ff" strokeWidth="1.5" />
          <line x1="9" y1="11.3" x2="9" y2="14.3" stroke="#f3e8ff" strokeWidth="1.5" />
          <circle cx="15.4" cy="12.1" r="0.9" fill="#34d399" />
          <circle cx="17.2" cy="13.5" r="0.9" fill="#f472b6" />
        </svg>
      );

    case 'glasius-chip-theme':
      return (
        <svg {...base}>
          <circle cx="12" cy="12" r="8" stroke="#93c5fd" strokeWidth="1.7" />
          <path d="M12 4a8 8 0 0 1 0 16V4Z" fill="#fde047" />
          <path d="M12 4a8 8 0 0 0 0 16V4Z" fill="rgba(99,102,241,0.45)" />
        </svg>
      );

    case 'glasius-chip-macos':
      return (
        <svg {...base}>
          <rect x="3.5" y="5" width="17" height="14" rx="2.6" fill="rgba(226,232,240,0.16)" stroke="#cbd5e1" strokeWidth="1.6" />
          <circle cx="7" cy="8.2" r="1" fill="#fb7185" />
          <circle cx="10" cy="8.2" r="1" fill="#fbbf24" />
          <circle cx="13" cy="8.2" r="1" fill="#34d399" />
          <line x1="3.5" y1="11" x2="20.5" y2="11" stroke="#94a3b8" strokeWidth="1.2" />
        </svg>
      );

    case 'glasius-chip-executed':
      return (
        <svg {...base}>
          <circle cx="12" cy="12" r="8.2" fill="rgba(16,185,129,0.22)" stroke="#34d399" strokeWidth="1.7" />
          <polyline points="8.3 12.2 10.9 14.8 16 9.3" stroke="#a7f3d0" strokeWidth="2" />
        </svg>
      );

    case 'lock-bing-valley':
      return (
        <svg {...base}>
          <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="rgba(14,165,233,0.18)" stroke="#38bdf8" strokeWidth="1.6" />
          <circle cx="16" cy="9" r="1.8" fill="#fde047" />
          <path d="M4 17l4.8-5.5 3.6 3.5 2.4-2.2 5.2 4.2" stroke="#34d399" strokeWidth="1.7" />
        </svg>
      );

    case 'lock-sync-mirror':
      return (
        <svg {...base}>
          <rect x="3.5" y="5" width="12" height="9" rx="1.8" fill="rgba(99,102,241,0.22)" stroke="#818cf8" strokeWidth="1.6" />
          <rect x="8.5" y="10" width="12" height="9" rx="1.8" fill="rgba(34,211,238,0.2)" stroke="#22d3ee" strokeWidth="1.6" />
        </svg>
      );

    case 'lock-custom-frame':
      return (
        <svg {...base}>
          <rect x="4" y="4" width="16" height="16" rx="3" fill="rgba(236,72,153,0.18)" stroke="#f472b6" strokeWidth="1.6" />
          <circle cx="9.2" cy="9.2" r="1.6" fill="#fbcfe8" />
          <path d="M5 17.5 10.5 12l3.2 3.2 2.3-2.3 3 4.6" stroke="#f9a8d4" strokeWidth="1.6" />
        </svg>
      );

    case 'lock-preset-prism':
      return (
        <svg {...base}>
          <circle cx="9.5" cy="10" r="4.2" fill="rgba(244,63,94,0.35)" stroke="#fb7185" strokeWidth="1.5" />
          <circle cx="14.5" cy="10" r="4.2" fill="rgba(56,189,248,0.35)" stroke="#38bdf8" strokeWidth="1.5" />
          <circle cx="12" cy="14.5" r="4.2" fill="rgba(250,204,21,0.32)" stroke="#facc15" strokeWidth="1.5" />
        </svg>
      );

    case 'lock-aurora-curtain':
      return (
        <svg {...base}>
          <path d="M4 17C6.5 9 9.5 6 12 10.5S17.5 14 20 6" stroke="#34d399" strokeWidth="1.9" />
          <path d="M4 19.5c3-5.5 6-7 9-3.5s5.5 1.5 7-4" stroke="#a855f7" strokeWidth="1.6" />
          <circle cx="7" cy="6.2" r="1" fill="#e2e8f0" />
          <circle cx="15.5" cy="5.5" r="0.9" fill="#bae6fd" />
        </svg>
      );

    case 'lock-depth-parallax':
      return (
        <svg {...base}>
          <path d="M3.5 17.5 9.5 8.5l4.2 5.2 2.8-3.4 4 7.2H3.5Z" fill="rgba(168,85,247,0.22)" stroke="#c084fc" strokeWidth="1.6" />
          <line x1="5" y1="20.5" x2="19" y2="20.5" stroke="#38bdf8" strokeWidth="1.7" />
        </svg>
      );

    case 'lock-ai-dialogue':
      return (
        <svg {...base}>
          <path d="M4.5 6.5h11a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H9.5l-3.5 2.8v-2.8h-1.5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2Z" fill="rgba(34,211,238,0.2)" stroke="#22d3ee" strokeWidth="1.6" />
          <line x1="7.5" y1="10" x2="13.5" y2="10" stroke="#cffafe" strokeWidth="1.5" />
          <line x1="7.5" y1="12.8" x2="11.5" y2="12.8" stroke="#a5f3fc" strokeWidth="1.5" />
        </svg>
      );

    // ---- 10 DISTINCT JAPAN LOCATIONS (each landmark uniquely drawn) ----
    case 'loc-saitama': // Rolling Kanto wheat plains + gentle horizon ridge
      return (
        <svg {...base}>
          <path d="M3 16c4-2.5 8-2.5 12 0 2 1.2 4 1.2 6 0" stroke="#84cc16" strokeWidth="1.8" />
          <path d="M3 19.5c5-2 10-2 18 0" stroke="#4ade80" strokeWidth="1.7" />
          <path d="M8 14V7.5M8 10.5 5.8 8.5M8 10.5l2.2-2" stroke="#facc15" strokeWidth="1.6" />
          <circle cx="17.2" cy="7.5" r="2.2" fill="#fde047" />
        </svg>
      );

    case 'loc-tokyo': // Iconic lattice spire tower + metropolitan skyline
      return (
        <svg {...base}>
          <path d="M12 3.5 9.2 19.5M12 3.5l2.8 16M9.8 11h4.4M8.8 15.5h6.4" stroke="#fb7185" strokeWidth="1.7" />
          <rect x="4" y="12.5" width="3.5" height="7" rx="0.6" fill="rgba(56,189,248,0.25)" stroke="#38bdf8" strokeWidth="1.4" />
          <rect x="16.5" y="10.5" width="3.5" height="9" rx="0.6" fill="rgba(56,189,248,0.25)" stroke="#38bdf8" strokeWidth="1.4" />
        </svg>
      );

    case 'loc-yokohama': // Harbor Ferris wheel + bayfront tower
      return (
        <svg {...base}>
          <circle cx="14.5" cy="11.5" r="5" stroke="#38bdf8" strokeWidth="1.6" fill="rgba(56,189,248,0.16)" />
          <line x1="14.5" y1="11.5" x2="11.5" y2="19.5" stroke="#7dd3fc" strokeWidth="1.5" />
          <line x1="14.5" y1="11.5" x2="17.5" y2="19.5" stroke="#7dd3fc" strokeWidth="1.5" />
          <path d="M4.5 19.5V8l3.5-2.5V19.5" stroke="#a5b4fc" strokeWidth="1.6" />
        </svg>
      );

    case 'loc-osaka': // Twin sky-arch observatory tower
      return (
        <svg {...base}>
          <rect x="5" y="6.5" width="4.5" height="13" rx="0.8" fill="rgba(251,146,60,0.22)" stroke="#fb923c" strokeWidth="1.6" />
          <rect x="14.5" y="6.5" width="4.5" height="13" rx="0.8" fill="rgba(251,146,60,0.22)" stroke="#fb923c" strokeWidth="1.6" />
          <rect x="4" y="5" width="16" height="3" rx="1" fill="#fdba74" />
          <circle cx="12" cy="6.5" r="1" fill="#0f172a" />
        </svg>
      );

    case 'loc-tsukuba': // Distinctive twin-peak Mt. Tsukuba over open plains
      return (
        <svg {...base}>
          <path d="M3.5 18.5 9 9.5l3 3.2 3-3.2 5.5 9H3.5Z" fill="rgba(52,211,153,0.22)" stroke="#34d399" strokeWidth="1.7" />
          <line x1="3" y1="20.5" x2="21" y2="20.5" stroke="#a7f3d0" strokeWidth="1.5" />
        </svg>
      );

    case 'loc-nagano': // Jagged triple alpine massif peaks
      return (
        <svg {...base}>
          <path d="M3 19.5 7.5 10l2.8 4.2L14 5.5l4 8.5 3 5.5H3Z" fill="rgba(148,163,184,0.25)" stroke="#cbd5e1" strokeWidth="1.6" />
          <polyline points="12.3 9.2 14 10.5 15.6 9.2" stroke="#ffffff" strokeWidth="1.6" />
        </svg>
      );

    case 'loc-fuji': // Iconic symmetrical snow-capped volcanic cone
      return (
        <svg {...base}>
          <path d="M3 19.5C7 16 9.2 11 10.3 6.5h3.4C14.8 11 17 16 21 19.5H3Z" fill="rgba(96,165,250,0.26)" stroke="#60a5fa" strokeWidth="1.6" />
          <path d="M9.6 9.5 11 11l1-1.3 1 1.3 1.4-1.5" stroke="#ffffff" strokeWidth="1.7" />
        </svg>
      );

    case 'loc-shirakawago': // Steep Gassho-zukuri thatched mountain chalet
      return (
        <svg {...base}>
          <polygon points="12,4.5 4.5,19 19.5,19" fill="rgba(251,191,36,0.22)" stroke="#fbbf24" strokeWidth="1.7" />
          <rect x="9.5" y="13.5" width="5" height="5.5" rx="0.6" stroke="#fef3c7" strokeWidth="1.4" />
          <line x1="8" y1="10.5" x2="16" y2="10.5" stroke="#fde68a" strokeWidth="1.4" />
        </svg>
      );

    case 'loc-sapporo': // Northern star spire & snow-country clock gable
      return (
        <svg {...base}>
          <path d="M6 19.5V10l6-4.5L18 10v9.5H6Z" fill="rgba(125,211,252,0.2)" stroke="#7dd3fc" strokeWidth="1.6" />
          <circle cx="12" cy="12.5" r="2.3" stroke="#ffffff" strokeWidth="1.4" />
          <line x1="12" y1="12.5" x2="12" y2="11" stroke="#38bdf8" strokeWidth="1.3" />
          <line x1="12" y1="3" x2="12" y2="5.5" stroke="#e0f2fe" strokeWidth="1.5" />
        </svg>
      );

    case 'loc-custom': // Precision geo-radar pin
      return (
        <svg {...base}>
          <path d="M12 20.5s6-5.6 6-10.2a6 6 0 1 0-12 0c0 4.6 6 10.2 6 10.2Z" fill="rgba(244,63,94,0.24)" stroke="#fb7185" strokeWidth="1.7" />
          <circle cx="12" cy="10.3" r="2.2" fill="#ffe4e6" />
        </svg>
      );

    case 'terrain-auto':
      return (
        <svg {...base}>
          <circle cx="12" cy="12" r="7.5" stroke="#38bdf8" strokeWidth="1.6" strokeDasharray="3 2.5" />
          <polygon points="12,7 15.5,12 12,17 8.5,12" fill="#7dd3fc" />
        </svg>
      );

    case 'terrain-plains':
      return (
        <svg {...base}>
          <path d="M3 16.5Q9 12.5 15 15.5T21 15" stroke="#4ade80" strokeWidth="1.8" />
          <path d="M3 20Q12 17 21 20" stroke="#86efac" strokeWidth="1.6" />
        </svg>
      );

    case 'terrain-urban':
      return (
        <svg {...base}>
          <rect x="4" y="10" width="4.5" height="10" rx="0.6" stroke="#60a5fa" strokeWidth="1.6" />
          <rect x="9.8" y="5" width="4.8" height="15" rx="0.6" fill="rgba(96,165,250,0.22)" stroke="#93c5fd" strokeWidth="1.6" />
          <rect x="16" y="12" width="4" height="8" rx="0.6" stroke="#60a5fa" strokeWidth="1.6" />
        </svg>
      );

    case 'terrain-mountain':
      return (
        <svg {...base}>
          <path d="M3 19.5 10.5 6.5l4.2 7.2 2.3-3.5 4 9.3H3Z" fill="rgba(167,139,250,0.22)" stroke="#c4b5fd" strokeWidth="1.65" />
        </svg>
      );

    case 'env-rust-dsp':
      return (
        <svg {...base}>
          <polygon points="12,3.5 19.2,7.7 19.2,16.3 12,20.5 4.8,16.3 4.8,7.7" fill="rgba(251,146,60,0.24)" stroke="#fb923c" strokeWidth="1.7" />
          <circle cx="12" cy="12" r="2.6" stroke="#fed7aa" strokeWidth="1.6" />
        </svg>
      );

    case 'env-snow-gauge':
      return (
        <svg {...base}>
          <line x1="12" y1="3.5" x2="12" y2="20.5" stroke="#bae6fd" strokeWidth="1.6" />
          <line x1="4.6" y1="7.8" x2="19.4" y2="16.2" stroke="#bae6fd" strokeWidth="1.6" />
          <line x1="19.4" y1="7.8" x2="4.6" y2="16.2" stroke="#bae6fd" strokeWidth="1.6" />
          <circle cx="12" cy="12" r="2" fill="#e0f2fe" />
        </svg>
      );

    case 'env-audio-skyline':
      return (
        <svg {...base}>
          <line x1="4.5" y1="16" x2="4.5" y2="12" stroke="#38bdf8" strokeWidth="2" />
          <line x1="8.2" y1="18" x2="8.2" y2="7.5" stroke="#818cf8" strokeWidth="2" />
          <line x1="12" y1="19.5" x2="12" y2="4.5" stroke="#f472b6" strokeWidth="2" />
          <line x1="15.8" y1="17.5" x2="15.8" y2="9" stroke="#c084fc" strokeWidth="2" />
          <line x1="19.5" y1="15.5" x2="19.5" y2="12" stroke="#38bdf8" strokeWidth="2" />
        </svg>
      );

    case 'weather-auto':
      return (
        <svg {...base}>
          <path d="M18.5 11.5a6.5 6.5 0 1 0-1.4 4.1" stroke="#38bdf8" strokeWidth="1.7" />
          <polyline points="16.2 8.5 18.8 11.5 21 8.8" stroke="#7dd3fc" strokeWidth="1.7" />
        </svg>
      );

    case 'weather-sunny':
      return (
        <svg {...base}>
          <circle cx="12" cy="12" r="4.5" fill="#facc15" stroke="#f59e0b" strokeWidth="1.5" />
          <path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M18 6l-1.4 1.4M7.4 16.6 6 18" stroke="#fde047" strokeWidth="1.6" />
        </svg>
      );

    case 'weather-partly':
      return (
        <svg {...base}>
          <circle cx="9.2" cy="9.2" r="3.4" fill="#fde047" />
          <path d="M8.5 18h8.8a3.2 3.2 0 0 0 .5-6.4 4.6 4.6 0 0 0-8.9-1.2A3 3 0 0 0 8.5 18Z" fill="rgba(226,232,240,0.85)" stroke="#94a3b8" strokeWidth="1.3" />
        </svg>
      );

    case 'weather-cloudy':
      return (
        <svg {...base}>
          <path d="M6.8 17.5h10.8a3.4 3.4 0 0 0 .4-6.8 5 5 0 0 0-9.6-1.4 3.4 3.4 0 0 0-1.6 8.2Z" fill="rgba(203,213,225,0.4)" stroke="#cbd5e1" strokeWidth="1.6" />
        </svg>
      );

    case 'weather-light-rain':
      return (
        <svg {...base}>
          <path d="M6.5 14h10.5a3 3 0 0 0 .4-6 4.5 4.5 0 0 0-8.6-1.2A3 3 0 0 0 6.5 14Z" fill="rgba(148,163,184,0.35)" stroke="#cbd5e1" strokeWidth="1.5" />
          <line x1="9" y1="16.8" x2="8.2" y2="19.5" stroke="#7dd3fc" strokeWidth="1.7" />
          <line x1="14.5" y1="16.8" x2="13.7" y2="19.5" stroke="#7dd3fc" strokeWidth="1.7" />
        </svg>
      );

    case 'weather-rainy':
      return (
        <svg {...base}>
          <path d="M6.5 13.5h10.5a3 3 0 0 0 .4-6 4.5 4.5 0 0 0-8.6-1.2A3 3 0 0 0 6.5 13.5Z" fill="rgba(56,189,248,0.24)" stroke="#7dd3fc" strokeWidth="1.5" />
          <line x1="8" y1="16" x2="6.8" y2="20" stroke="#38bdf8" strokeWidth="1.7" />
          <line x1="12" y1="16" x2="10.8" y2="20" stroke="#38bdf8" strokeWidth="1.7" />
          <line x1="16" y1="16" x2="14.8" y2="20" stroke="#38bdf8" strokeWidth="1.7" />
        </svg>
      );

    case 'weather-heavy-rain':
      return (
        <svg {...base}>
          <path d="M6.5 13h10.5a3 3 0 0 0 .4-6 4.5 4.5 0 0 0-8.6-1.2A3 3 0 0 0 6.5 13Z" fill="rgba(30,64,175,0.45)" stroke="#60a5fa" strokeWidth="1.6" />
          <line x1="7.5" y1="15.2" x2="5.5" y2="20.5" stroke="#38bdf8" strokeWidth="1.8" />
          <line x1="11.5" y1="15.2" x2="9.5" y2="20.5" stroke="#38bdf8" strokeWidth="1.8" />
          <line x1="15.5" y1="15.2" x2="13.5" y2="20.5" stroke="#38bdf8" strokeWidth="1.8" />
          <line x1="19" y1="15.2" x2="17" y2="20.5" stroke="#38bdf8" strokeWidth="1.8" />
        </svg>
      );

    case 'weather-thunder':
      return (
        <svg {...base}>
          <path d="M6.5 13h10.5a3 3 0 0 0 .4-6 4.5 4.5 0 0 0-8.6-1.2A3 3 0 0 0 6.5 13Z" fill="rgba(99,102,241,0.35)" stroke="#a5b4fc" strokeWidth="1.5" />
          <polygon points="12.5,12.5 9.2,17.2 12,17.2 10.8,21 15.2,15.6 12.4,15.6" fill="#fde047" />
        </svg>
      );

    case 'weather-fog':
      return (
        <svg {...base}>
          <line x1="4" y1="8.5" x2="19" y2="8.5" stroke="#cbd5e1" strokeWidth="1.9" />
          <line x1="6" y1="12.5" x2="20" y2="12.5" stroke="#94a3b8" strokeWidth="1.9" />
          <line x1="4" y1="16.5" x2="17" y2="16.5" stroke="#cbd5e1" strokeWidth="1.9" />
        </svg>
      );

    case 'weather-snow':
      return (
        <svg {...base}>
          <path d="M6.5 13h10.5a3 3 0 0 0 .4-6 4.5 4.5 0 0 0-8.6-1.2A3 3 0 0 0 6.5 13Z" fill="rgba(224,242,254,0.28)" stroke="#bae6fd" strokeWidth="1.5" />
          <circle cx="8.5" cy="17.2" r="1.3" fill="#ffffff" />
          <circle cx="12.5" cy="19.2" r="1.3" fill="#bae6fd" />
          <circle cx="16.2" cy="16.8" r="1.3" fill="#ffffff" />
        </svg>
      );

    case 'weather-blizzard':
      return (
        <svg {...base}>
          <path d="M4 9.5h12.5a2.5 2.5 0 1 0-2.2-3.6" stroke="#bae6fd" strokeWidth="1.7" />
          <path d="M3.5 14h15a2.5 2.5 0 1 1-2.2 3.6" stroke="#e0f2fe" strokeWidth="1.7" />
          <circle cx="7" cy="18.2" r="1.2" fill="#ffffff" />
          <circle cx="12" cy="18.8" r="1.2" fill="#7dd3fc" />
        </svg>
      );

    case 'weather-sunshower':
      return (
        <svg {...base}>
          <path d="M4.5 17a7.5 7.5 0 0 1 15 0" stroke="#f43f5e" strokeWidth="1.7" />
          <path d="M7.2 17a4.8 4.8 0 0 1 9.6 0" stroke="#facc15" strokeWidth="1.7" />
          <path d="M9.8 17a2.2 2.2 0 0 1 4.4 0" stroke="#38bdf8" strokeWidth="1.7" />
        </svg>
      );

    case 'weather-aurora':
      return (
        <svg {...base}>
          <path d="M4 17.5C6.5 8 10 6.5 12.5 11s5.5 3.5 7.5-5" stroke="#2dd4bf" strokeWidth="1.9" />
          <path d="M4.5 19.5c3.5-5 6.5-5.5 9-2.2s4.8.8 6.5-3.8" stroke="#c084fc" strokeWidth="1.5" />
        </svg>
      );
  }
}

export function locationPresetToUniqueIconId(presetId: string): DesktopUniqueIconId {
  switch (presetId) {
    case 'saitama':
      return 'loc-saitama';
    case 'tokyo':
      return 'loc-tokyo';
    case 'yokohama':
      return 'loc-yokohama';
    case 'osaka':
      return 'loc-osaka';
    case 'tsukuba':
      return 'loc-tsukuba';
    case 'nagano':
      return 'loc-nagano';
    case 'fuji':
      return 'loc-fuji';
    case 'shirakawago':
      return 'loc-shirakawago';
    case 'sapporo':
      return 'loc-sapporo';
    default:
      return 'loc-custom';
  }
}

export function weatherModeToUniqueIconId(mode: string): DesktopUniqueIconId {
  switch (mode) {
    case 'Sunny':
      return 'weather-sunny';
    case 'PartlyCloudy':
      return 'weather-partly';
    case 'Cloudy':
      return 'weather-cloudy';
    case 'LightRain':
      return 'weather-light-rain';
    case 'Rainy':
      return 'weather-rainy';
    case 'HeavyRain':
      return 'weather-heavy-rain';
    case 'Thunderstorm':
      return 'weather-thunder';
    case 'Fog':
      return 'weather-fog';
    case 'Snow':
      return 'weather-snow';
    case 'HeavySnow':
      return 'weather-blizzard';
    case 'Sunshower':
      return 'weather-sunshower';
    case 'Aurora':
      return 'weather-aurora';
    default:
      return 'weather-auto';
  }
}
