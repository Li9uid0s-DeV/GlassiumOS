import React from 'react';
import { Icon, type IconName } from './Icon';

// -------------------------------------------------------------------------
// Material Symbols 3 Inline SVG Adapter & Mapping Registry (Step 15)
// - Eliminates all raw Material Symbols font ligature strings (zero leaks
//   when offline or when Google Fonts fail to load).
// - License:
//   * lucide-react inline SVG icons: ISC License (no UI attribution needed)
//   * Material Symbols 3 reference spec: Apache-2.0 (no webfont bundled)
// - Stitch design integration: drop future custom Stitch SVG components into
//   STITCH_ICON_OVERRIDES below to replace visuals without touching call sites.
// -------------------------------------------------------------------------

export interface MaterialSymbolMappingEntry {
  icon: IconName;
  filled?: boolean;
  fallbackNote?: string;
}

export const MATERIAL_SYMBOL_MAP: Record<string, MaterialSymbolMappingEntry> = {
  // Navigation & Window Controls
  arrow_back: { icon: 'ArrowLeft' },
  arrow_forward: { icon: 'ArrowRight' },
  refresh: { icon: 'RefreshCw' },
  home: { icon: 'Home' },
  close: { icon: 'X' },
  add: { icon: 'Plus' },
  menu: { icon: 'Menu' },
  dock_to_left: { icon: 'PanelLeft' },
  dock_to_right: { icon: 'PanelRight' },
  dock_to_bottom: { icon: 'PanelBottom' },

  // Browser, Web & Skins
  public: { icon: 'Globe' },
  explore: { icon: 'Compass' },
  search: { icon: 'Search' },
  lock: { icon: 'Lock' },
  smart_display: { icon: 'Tv' },
  sports_esports: { icon: 'Gamepad2' },
  local_fire_department: { icon: 'Flame' },
  play_arrow: { icon: 'Play', filled: true },
  pause: { icon: 'Pause', filled: true },
  download: { icon: 'Download' },
  upload: { icon: 'Upload' },
  code: { icon: 'Code' },
  description: { icon: 'FileText' },
  menu_book: { icon: 'BookOpen' },
  music_note: { icon: 'Music' },
  cloud_queue: { icon: 'Cloud' },

  // Bookmarks & Favorites
  star: { icon: 'Star', filled: true },
  star_outline: { icon: 'Star', filled: false },
  bookmarks: { icon: 'Bookmark', fallbackNote: 'Single Bookmark icon used for bar toggle' },
  bookmark: { icon: 'Bookmark', filled: true },
  bookmark_add: { icon: 'Bookmark', fallbackNote: 'Paired with Add Current text label' },
  bookmark_remove: { icon: 'Bookmark', fallbackNote: 'Paired with Remove text label' },

  // Settings, Diagnostics & States
  tune: { icon: 'SlidersHorizontal' },
  settings: { icon: 'Settings' },
  dns: { icon: 'Server' },
  network_check: { icon: 'Activity' },
  check_circle: { icon: 'CheckCircle2' },
  error: { icon: 'AlertCircle' },
  warning: { icon: 'AlertTriangle' },
  info: { icon: 'Info' },
  progress_activity: { icon: 'Loader2' },
};

export interface StitchIconOverrideProps {
  size: number;
  className?: string;
  strokeWidth: number;
  filled?: boolean;
}

/**
 * Future Stitch SVG drop-in registry.
 * Empty until Stitch icon assets (SVG/HTML/image) are provided.
 */
export const STITCH_ICON_OVERRIDES: Partial<
  Record<string, React.ComponentType<StitchIconOverrideProps>>
> = {};

export function getMaterialSymbolStrokeWidth(size: number): number {
  if (size <= 14) return 2.0;
  if (size >= 24) return 1.65;
  return 1.8;
}

export interface MaterialSymbolIconProps {
  name: string;
  size?: number;
  className?: string;
  filled?: boolean;
  ariaLabel?: string;
  title?: string;
}

/**
 * Renders a Material Symbols 3 semantic name strictly as an inline SVG.
 * Never renders raw ligature text even for unknown names (falls back to File SVG).
 */
export function MaterialSymbolIcon({
  name,
  size = 16,
  className = '',
  filled,
  ariaLabel,
  title,
}: MaterialSymbolIconProps) {
  const key = String(name || '').trim().toLowerCase();
  const mapped = MATERIAL_SYMBOL_MAP[key];
  const isFilled = filled ?? mapped?.filled ?? false;
  const strokeWidth = getMaterialSymbolStrokeWidth(size);
  const Override = STITCH_ICON_OVERRIDES[key];

  const iconEl = Override ? (
    <Override
      size={size}
      strokeWidth={strokeWidth}
      filled={isFilled}
      className={className}
    />
  ) : (
    <Icon
      name={mapped ? mapped.icon : 'File'}
      size={size}
      strokeWidth={strokeWidth}
      fluent={false}
      className={`${isFilled ? '[&>*]:fill-current' : ''} ${className}`.trim()}
    />
  );

  return (
    <span
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
      title={title}
      className="inline-flex items-center justify-center shrink-0 leading-none select-none"
    >
      {iconEl}
    </span>
  );
}
