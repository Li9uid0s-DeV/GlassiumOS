import React from 'react';

export type MaterialSymbolName =
  | 'play_arrow'
  | 'pause'
  | 'skip_previous'
  | 'skip_next'
  | 'shuffle'
  | 'repeat'
  | 'repeat_one'
  | 'volume_up'
  | 'volume_down'
  | 'volume_off'
  | 'equalizer'
  | 'graphic_eq'
  | 'tune'
  | 'lyrics'
  | 'translate'
  | 'record_voice_over'
  | 'view_in_ar'
  | 'auto_awesome'
  | 'magic_button'
  | 'cast'
  | 'speaker'
  | 'speaker_group'
  | 'headphones'
  | 'timer'
  | 'queue_music'
  | 'music_note'
  | 'album'
  | 'person'
  | 'favorite'
  | 'search'
  | 'explore'
  | 'library_music'
  | 'import_export'
  | 'settings'
  | 'close'
  | 'keyboard_arrow_down'
  | 'arrow_back'
  | 'add'
  | 'remove'
  | 'delete'
  | 'download'
  | 'open_in_full'
  | 'close_fullscreen'
  | 'drag_indicator'
  | 'smart_display'
  | 'dock_to_left'
  | 'more_horiz'
  | 'verified'
  | 'warning'
  | 'sync'
  | 'bolt'
  | 'mic'
  | 'piano'
  | 'horizontal_rule'
  | 'playlist_add'
  | 'check'
  | 'chevron_right'
  | 'open_in_new'
  | 'memory'
  | 'replay';

export interface MaterialSymbolProps {
  name: MaterialSymbolName;
  size?: number;
  filled?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * GlassiumOS Material Symbols Rounded (3-style) Inline SVG component.
 * Renders crisp 24x24 rounded vector geometry directly in React so
 * icon ligature text never flashes or leaks when fonts are offline.
 */
export function MaterialSymbol({
  name,
  size = 18,
  filled = false,
  className = '',
  style,
}: MaterialSymbolProps) {
  const commonProps = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    className: `inline-block shrink-0 align-middle ${className}`.trim(),
    style,
  };

  switch (name) {
    case 'play_arrow':
      return (
        <svg {...commonProps}>
          <path
            d="M8 5.6v12.8c0 .85.94 1.36 1.66.9l9.78-6.4c.65-.42.65-1.38 0-1.8L9.66 4.7C8.94 4.24 8 4.75 8 5.6Z"
            fill={filled ? 'currentColor' : 'none'}
          />
        </svg>
      );

    case 'pause':
      return (
        <svg {...commonProps}>
          <rect
            x="6.5"
            y="5"
            width="3.6"
            height="14"
            rx="1.2"
            fill={filled ? 'currentColor' : 'none'}
          />
          <rect
            x="13.9"
            y="5"
            width="3.6"
            height="14"
            rx="1.2"
            fill={filled ? 'currentColor' : 'none'}
          />
        </svg>
      );

    case 'skip_previous':
      return (
        <svg {...commonProps}>
          <line x1="6" y1="6" x2="6" y2="18" />
          <path
            d="M18 6.5v11c0 .75-.84 1.2-1.48.78L9.2 12.78a.94.94 0 0 1 0-1.56l7.32-5.5c.64-.42 1.48.03 1.48.78Z"
            fill={filled ? 'currentColor' : 'none'}
          />
        </svg>
      );

    case 'skip_next':
      return (
        <svg {...commonProps}>
          <line x1="18" y1="6" x2="18" y2="18" />
          <path
            d="M6 6.5v11c0 .75.84 1.2 1.48.78l7.32-5.5a.94.94 0 0 0 0-1.56L7.48 5.72C6.84 5.3 6 5.75 6 6.5Z"
            fill={filled ? 'currentColor' : 'none'}
          />
        </svg>
      );

    case 'shuffle':
      return (
        <svg {...commonProps}>
          <path d="M4 7h3.2c1.2 0 2.3.6 3 1.6l3.6 5.8c.7 1 1.8 1.6 3 1.6H20" />
          <path d="M4 17h3.2c1.2 0 2.3-.6 3-1.6l.9-1.4" />
          <path d="M13.8 9.6c.7-1 1.8-1.6 3-1.6H20" />
          <polyline points="17.5 5.5 20 8 17.5 10.5" />
          <polyline points="17.5 13.5 20 16 17.5 18.5" />
        </svg>
      );

    case 'repeat':
      return (
        <svg {...commonProps}>
          <path d="M17 4.5 20 7.5l-3 3" />
          <path d="M4 12v-1.5A3 3 0 0 1 7 7.5h13" />
          <path d="M7 19.5 4 16.5l3-3" />
          <path d="M20 12v1.5a3 3 0 0 1-3 3H4" />
        </svg>
      );

    case 'repeat_one':
      return (
        <svg {...commonProps}>
          <path d="M17 4.5 20 7.5l-3 3" />
          <path d="M4 12v-1.5A3 3 0 0 1 7 7.5h13" />
          <path d="M7 19.5 4 16.5l3-3" />
          <path d="M20 12v1.5a3 3 0 0 1-3 3H4" />
          <path d="M11.3 10.6 12.6 9.8v4.6" />
        </svg>
      );

    case 'volume_up':
      return (
        <svg {...commonProps}>
          <path
            d="M4.5 9.5h3.3l4.7-4v13l-4.7-4H4.5a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Z"
            fill={filled ? 'currentColor' : 'none'}
          />
          <path d="M15.8 9.2a4 4 0 0 1 0 5.6" />
          <path d="M18.4 6.8a7.4 7.4 0 0 1 0 10.4" />
        </svg>
      );

    case 'volume_down':
      return (
        <svg {...commonProps}>
          <path
            d="M5 9.5h3.3l4.7-4v13l-4.7-4H5a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Z"
            fill={filled ? 'currentColor' : 'none'}
          />
          <path d="M16.2 9.4a3.8 3.8 0 0 1 0 5.2" />
        </svg>
      );

    case 'volume_off':
      return (
        <svg {...commonProps}>
          <path d="M4.5 9.5h3.3l4.7-4v13l-4.7-4H4.5a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Z" />
          <line x1="16" y1="9.5" x2="20.5" y2="14" />
          <line x1="20.5" y1="9.5" x2="16" y2="14" />
        </svg>
      );

    case 'equalizer':
      return (
        <svg {...commonProps}>
          <rect x="4.5" y="11" width="3" height="8.5" rx="1.2" fill={filled ? 'currentColor' : 'none'} />
          <rect x="10.5" y="4.5" width="3" height="15" rx="1.2" fill={filled ? 'currentColor' : 'none'} />
          <rect x="16.5" y="8" width="3" height="11.5" rx="1.2" fill={filled ? 'currentColor' : 'none'} />
        </svg>
      );

    case 'graphic_eq':
      return (
        <svg {...commonProps}>
          <line x1="4" y1="10" x2="4" y2="14" />
          <line x1="8" y1="6.5" x2="8" y2="17.5" />
          <line x1="12" y1="3.5" x2="12" y2="20.5" />
          <line x1="16" y1="7" x2="16" y2="17" />
          <line x1="20" y1="10" x2="20" y2="14" />
        </svg>
      );

    case 'tune':
      return (
        <svg {...commonProps}>
          <line x1="4" y1="6.5" x2="11" y2="6.5" />
          <line x1="15" y1="6.5" x2="20" y2="6.5" />
          <circle cx="13" cy="6.5" r="2" />
          <line x1="4" y1="12" x2="7" y2="12" />
          <line x1="11" y1="12" x2="20" y2="12" />
          <circle cx="9" cy="12" r="2" />
          <line x1="4" y1="17.5" x2="14" y2="17.5" />
          <line x1="18" y1="17.5" x2="20" y2="17.5" />
          <circle cx="16" cy="17.5" r="2" />
        </svg>
      );

    case 'lyrics':
      return (
        <svg {...commonProps}>
          <path d="M13 17H7l-3 3V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3" />
          <line x1="7.5" y1="8.5" x2="13.5" y2="8.5" />
          <line x1="7.5" y1="12" x2="11.5" y2="12" />
          <circle cx="16.5" cy="17.5" r="2" />
          <path d="M18.5 17.5V11l3-1" />
        </svg>
      );

    case 'translate':
      return (
        <svg {...commonProps}>
          <path d="M4 6h9" />
          <path d="M8.5 4v2" />
          <path d="M11 6c-.5 3.6-2.5 6.8-6.2 8.5" />
          <path d="M6.2 9.2c1.2 2 3 3.8 5.2 5" />
          <path d="M13.5 19.5 17 11l3.5 8.5" />
          <line x1="14.7" y1="16.8" x2="19.3" y2="16.8" />
        </svg>
      );

    case 'record_voice_over':
      return (
        <svg {...commonProps}>
          <circle cx="8.5" cy="8.5" r="3" />
          <path d="M3.5 18.5c.4-2.7 2.4-4.5 5-4.5s4.6 1.8 5 4.5" />
          <path d="M15.4 7.5a3.5 3.5 0 0 1 0 5" />
          <path d="M18.2 5.2a6.8 6.8 0 0 1 0 9.6" />
        </svg>
      );

    case 'view_in_ar':
      return (
        <svg {...commonProps}>
          <path d="M4 7.5V5.5A1.5 1.5 0 0 1 5.5 4h2" />
          <path d="M16.5 4h2A1.5 1.5 0 0 1 20 5.5v2" />
          <path d="M4 16.5v2A1.5 1.5 0 0 0 5.5 20h2" />
          <path d="M16.5 20h2a1.5 1.5 0 0 0 1.5-1.5v-2" />
          <polygon points="12 7 16.5 9.5 16.5 14.5 12 17 7.5 14.5 7.5 9.5" />
          <polyline points="7.5 9.5 12 12 16.5 9.5" />
          <line x1="12" y1="12" x2="12" y2="17" />
        </svg>
      );

    case 'auto_awesome':
      return (
        <svg {...commonProps}>
          <path
            d="M11 3.5 12.6 8.4 17.5 10l-4.9 1.6L11 16.5l-1.6-4.9L4.5 10l4.9-1.6L11 3.5Z"
            fill={filled ? 'currentColor' : 'none'}
          />
          <path d="M18 14.5 18.9 17.1 21.5 18l-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9.9-2.6Z" />
        </svg>
      );

    case 'magic_button':
      return (
        <svg {...commonProps}>
          <path d="M10.5 4 12 8.2 16.2 9.7 12 11.2 10.5 15.4 9 11.2 4.8 9.7 9 8.2 10.5 4Z" />
          <path d="M17.5 14 18.4 16.4 20.8 17.3 18.4 18.2 17.5 20.6 16.6 18.2 14.2 17.3 16.6 16.4 17.5 14Z" />
          <circle cx="17.8" cy="5.8" r="1.1" fill="currentColor" stroke="none" />
        </svg>
      );

    case 'cast':
      return (
        <svg {...commonProps}>
          <path d="M3.5 8.5V6.5A2 2 0 0 1 5.5 4.5h13a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-4" />
          <path d="M3.5 19.5h.01" />
          <path d="M3.5 15.5a4 4 0 0 1 4 4" />
          <path d="M3.5 11.8a7.7 7.7 0 0 1 7.7 7.7" />
        </svg>
      );

    case 'speaker':
      return (
        <svg {...commonProps}>
          <rect x="6" y="3.5" width="12" height="17" rx="2.2" />
          <circle cx="12" cy="8" r="1.2" />
          <circle cx="12" cy="14.5" r="3" />
          <circle cx="12" cy="14.5" r="0.8" fill="currentColor" stroke="none" />
        </svg>
      );

    case 'speaker_group':
      return (
        <svg {...commonProps}>
          <rect x="8.5" y="3.5" width="10.5" height="14.5" rx="2" />
          <circle cx="13.75" cy="7.3" r="1" />
          <circle cx="13.75" cy="12.8" r="2.3" />
          <path d="M5.5 7v11.5a2 2 0 0 0 2 2H15" />
        </svg>
      );

    case 'headphones':
      return (
        <svg {...commonProps}>
          <path d="M4.5 14v-2a7.5 7.5 0 0 1 15 0v2" />
          <rect x="3.5" y="13.5" width="3.5" height="6" rx="1.5" />
          <rect x="17" y="13.5" width="3.5" height="6" rx="1.5" />
        </svg>
      );

    case 'timer':
      return (
        <svg {...commonProps}>
          <line x1="9.5" y1="3.5" x2="14.5" y2="3.5" />
          <circle cx="12" cy="13.2" r="7.2" />
          <line x1="12" y1="13.2" x2="15.2" y2="10" />
          <line x1="17.5" y1="7.2" x2="19.2" y2="5.5" />
        </svg>
      );

    case 'queue_music':
      return (
        <svg {...commonProps}>
          <line x1="4" y1="6.5" x2="15.5" y2="6.5" />
          <line x1="4" y1="10.5" x2="15.5" y2="10.5" />
          <line x1="4" y1="14.5" x2="11" y2="14.5" />
          <circle cx="16.2" cy="17.5" r="2.2" />
          <path d="M18.4 17.5V10l2.6-.7" />
        </svg>
      );

    case 'music_note':
      return (
        <svg {...commonProps}>
          <circle cx="9" cy="17.2" r="2.8" fill={filled ? 'currentColor' : 'none'} />
          <path d="M11.8 17.2V5.5l6.7-1.5v4.2l-6.7 1.5" />
        </svg>
      );

    case 'album':
      return (
        <svg {...commonProps}>
          <circle cx="12" cy="12" r="8.5" />
          <circle cx="12" cy="12" r="2.5" />
          <circle cx="12" cy="12" r="0.6" fill="currentColor" stroke="none" />
        </svg>
      );

    case 'person':
      return (
        <svg {...commonProps}>
          <circle cx="12" cy="8" r="3.5" />
          <path d="M5 19.2c.6-3.2 3.3-5.2 7-5.2s6.4 2 7 5.2" />
        </svg>
      );

    case 'favorite':
      return (
        <svg {...commonProps}>
          <path
            d="M12 19.6s-7-4.5-7-9.6a4.2 4.2 0 0 1 7-3.1A4.2 4.2 0 0 1 19 10c0 5.1-7 9.6-7 9.6Z"
            fill={filled ? 'currentColor' : 'none'}
          />
        </svg>
      );

    case 'search':
      return (
        <svg {...commonProps}>
          <circle cx="10.8" cy="10.8" r="6.3" />
          <line x1="15.5" y1="15.5" x2="20" y2="20" />
        </svg>
      );

    case 'explore':
      return (
        <svg {...commonProps}>
          <circle cx="12" cy="12" r="8.5" />
          <polygon points="15.5 8.5 13.7 13.7 8.5 15.5 10.3 10.3" />
        </svg>
      );

    case 'library_music':
      return (
        <svg {...commonProps}>
          <rect x="7" y="4" width="13" height="13" rx="2" />
          <path d="M4 8v10a2 2 0 0 0 2 2h10" />
          <circle cx="12.5" cy="13" r="1.6" />
          <path d="M14.1 13V8.2l2.6-.7" />
        </svg>
      );

    case 'import_export':
      return (
        <svg {...commonProps}>
          <path d="M8.5 19V5" />
          <polyline points="5.5 8 8.5 5 11.5 8" />
          <path d="M15.5 5v14" />
          <polyline points="12.5 16 15.5 19 18.5 16" />
        </svg>
      );

    case 'settings':
      return (
        <svg {...commonProps}>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 3.8v2.1M12 18.1v2.1M4.9 7.9l1.8 1.1M17.3 15l1.8 1.1M4.9 16.1l1.8-1.1M17.3 9l1.8-1.1" />
          <circle cx="12" cy="12" r="6.8" strokeDasharray="3.2 2.4" />
        </svg>
      );

    case 'close':
      return (
        <svg {...commonProps}>
          <line x1="6" y1="6" x2="18" y2="18" />
          <line x1="18" y1="6" x2="6" y2="18" />
        </svg>
      );

    case 'keyboard_arrow_down':
      return (
        <svg {...commonProps}>
          <polyline points="6 9.5 12 15.5 18 9.5" />
        </svg>
      );

    case 'arrow_back':
      return (
        <svg {...commonProps}>
          <line x1="19" y1="12" x2="5.5" y2="12" />
          <polyline points="11.5 6 5.5 12 11.5 18" />
        </svg>
      );

    case 'add':
      return (
        <svg {...commonProps}>
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      );

    case 'remove':
      return (
        <svg {...commonProps}>
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      );

    case 'delete':
      return (
        <svg {...commonProps}>
          <path d="M5 7h14" />
          <path d="M9 4.5h6" />
          <path d="M7 7l1 12.5a1.5 1.5 0 0 0 1.5 1.4h5a1.5 1.5 0 0 0 1.5-1.4L17 7" />
        </svg>
      );

    case 'download':
      return (
        <svg {...commonProps}>
          <line x1="12" y1="4.5" x2="12" y2="15" />
          <polyline points="7.5 11 12 15.5 16.5 11" />
          <path d="M5 19h14" />
        </svg>
      );

    case 'open_in_full':
      return (
        <svg {...commonProps}>
          <polyline points="14 5 19 5 19 10" />
          <line x1="19" y1="5" x2="13.5" y2="10.5" />
          <polyline points="10 19 5 19 5 14" />
          <line x1="5" y1="19" x2="10.5" y2="13.5" />
        </svg>
      );

    case 'close_fullscreen':
      return (
        <svg {...commonProps}>
          <polyline points="14 10 14 5 19 5" transform="rotate(180 16.5 7.5)" />
          <line x1="19.5" y1="4.5" x2="14" y2="10" />
          <polyline points="10 14 10 19 5 19" transform="rotate(180 7.5 16.5)" />
          <line x1="4.5" y1="19.5" x2="10" y2="14" />
        </svg>
      );

    case 'drag_indicator':
      return (
        <svg {...commonProps} fill="currentColor" stroke="none">
          <circle cx="9" cy="6.5" r="1.45" />
          <circle cx="15" cy="6.5" r="1.45" />
          <circle cx="9" cy="12" r="1.45" />
          <circle cx="15" cy="12" r="1.45" />
          <circle cx="9" cy="17.5" r="1.45" />
          <circle cx="15" cy="17.5" r="1.45" />
        </svg>
      );

    case 'smart_display':
      return (
        <svg {...commonProps}>
          <rect x="3.5" y="5" width="17" height="14" rx="2.5" />
          <polygon points="10 9 15.5 12 10 15" fill={filled ? 'currentColor' : 'none'} />
        </svg>
      );

    case 'dock_to_left':
      return (
        <svg {...commonProps}>
          <rect x="3.5" y="4.5" width="17" height="15" rx="2.2" />
          <line x1="9.2" y1="4.5" x2="9.2" y2="19.5" />
        </svg>
      );

    case 'more_horiz':
      return (
        <svg {...commonProps} fill="currentColor" stroke="none">
          <circle cx="6" cy="12" r="1.65" />
          <circle cx="12" cy="12" r="1.65" />
          <circle cx="18" cy="12" r="1.65" />
        </svg>
      );

    case 'verified':
      return (
        <svg {...commonProps}>
          <path d="M12 3.5 18.8 6.2v5.4c0 4.3-2.9 7.8-6.8 9-3.9-1.2-6.8-4.7-6.8-9V6.2L12 3.5Z" />
          <polyline points="9.2 12.2 11.2 14.2 15.2 10" />
        </svg>
      );

    case 'warning':
      return (
        <svg {...commonProps}>
          <path d="M12 4.2 20 18.5a1 1 0 0 1-.87 1.5H4.87A1 1 0 0 1 4 18.5L12 4.2Z" />
          <line x1="12" y1="10" x2="12" y2="14" />
          <circle cx="12" cy="16.8" r="0.8" fill="currentColor" stroke="none" />
        </svg>
      );

    case 'sync':
      return (
        <svg {...commonProps}>
          <path d="M19.5 12a7.5 7.5 0 0 1-12.8 5.3" />
          <polyline points="6.5 14.5 6.7 17.5 9.7 17.3" />
          <path d="M4.5 12a7.5 7.5 0 0 1 12.8-5.3" />
          <polyline points="17.5 9.5 17.3 6.5 14.3 6.7" />
        </svg>
      );

    case 'bolt':
      return (
        <svg {...commonProps}>
          <polygon
            points="13.2 3.5 6 13.2 11.5 13.2 10.5 20.5 18 10.6 12.4 10.6"
            fill={filled ? 'currentColor' : 'none'}
          />
        </svg>
      );

    case 'mic':
      return (
        <svg {...commonProps}>
          <rect x="9" y="4" width="6" height="10" rx="3" />
          <path d="M6 11.5a6 6 0 0 0 12 0" />
          <line x1="12" y1="17.5" x2="12" y2="20.5" />
          <line x1="9" y1="20.5" x2="15" y2="20.5" />
        </svg>
      );

    case 'piano':
      return (
        <svg {...commonProps}>
          <rect x="4" y="4.5" width="16" height="15" rx="2" />
          <line x1="9.3" y1="4.5" x2="9.3" y2="19.5" />
          <line x1="14.7" y1="4.5" x2="14.7" y2="19.5" />
          <rect x="7.8" y="4.5" width="3" height="8" rx="0.6" fill="currentColor" stroke="none" />
          <rect x="13.2" y="4.5" width="3" height="8" rx="0.6" fill="currentColor" stroke="none" />
        </svg>
      );

    case 'horizontal_rule':
      return (
        <svg {...commonProps}>
          <line x1="4.5" y1="12" x2="19.5" y2="12" />
        </svg>
      );

    case 'playlist_add':
      return (
        <svg {...commonProps}>
          <line x1="4" y1="7" x2="14.5" y2="7" />
          <line x1="4" y1="11.5" x2="14.5" y2="11.5" />
          <line x1="4" y1="16" x2="10.5" y2="16" />
          <line x1="16.5" y1="13" x2="16.5" y2="19" />
          <line x1="13.5" y1="16" x2="19.5" y2="16" />
        </svg>
      );

    case 'check':
      return (
        <svg {...commonProps}>
          <polyline points="5 12.5 9.8 17.2 19 7.5" />
        </svg>
      );

    case 'chevron_right':
      return (
        <svg {...commonProps}>
          <polyline points="9.5 6 15.5 12 9.5 18" />
        </svg>
      );

    case 'open_in_new':
      return (
        <svg {...commonProps}>
          <path d="M14.5 5H19v4.5" />
          <line x1="19" y1="5" x2="11" y2="13" />
          <path d="M18 13.5v4a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 5 17.5v-10A1.5 1.5 0 0 1 6.5 6h4" />
        </svg>
      );

    case 'memory':
      return (
        <svg {...commonProps}>
          <rect x="7" y="7" width="10" height="10" rx="1.8" />
          <rect x="10" y="10" width="4" height="4" rx="0.6" />
          <line x1="9.5" y1="4" x2="9.5" y2="7" />
          <line x1="14.5" y1="4" x2="14.5" y2="7" />
          <line x1="9.5" y1="17" x2="9.5" y2="20" />
          <line x1="14.5" y1="17" x2="14.5" y2="20" />
          <line x1="4" y1="9.5" x2="7" y2="9.5" />
          <line x1="4" y1="14.5" x2="7" y2="14.5" />
          <line x1="17" y1="9.5" x2="20" y2="9.5" />
          <line x1="17" y1="14.5" x2="20" y2="14.5" />
        </svg>
      );

    case 'replay':
      return (
        <svg {...commonProps}>
          <path d="M6.2 8.2A7.2 7.2 0 1 1 5 13.5" />
          <polyline points="5.5 4.8 5.7 8.7 9.6 8.4" />
        </svg>
      );
  }
}
